/**
 * SystemSettingsSection.tsx
 * Military EW platform configuration — network, radar, RF scanner,
 * jammer profiles, security, device management, simulation mode.
 */
import React, { useState } from "react";
import { useJammerTheme } from "../../../context/JammerThemeContext";

function Panel({ children, title, accent, style }: {
  children: React.ReactNode; title: string; accent?: string; style?: React.CSSProperties;
}) {
  const { t } = useJammerTheme();
  const a = accent ?? t.accent;
  return (
    <div style={{ background: t.panel, border: `1px solid ${t.border}`, borderRadius: 10, padding: "10px 12px", display: "flex", flexDirection: "column", gap: 8, boxShadow: t.cardShadow, ...style }}>
      <div style={{ fontSize: 9, color: a, letterSpacing: "2px", textTransform: "uppercase", fontWeight: 800 }}>{title}</div>
      <div style={{ height: 1, background: `linear-gradient(90deg,transparent,${a}40,transparent)` }} />
      {children}
    </div>
  );
}

function SettingRow({ label, desc, children }: { label: string; desc?: string; children: React.ReactNode }) {
  const { t } = useJammerTheme();
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "7px 0", borderBottom: `1px solid ${t.darkBorder}` }}>
      <div>
        <div style={{ fontSize: 10, color: t.text, fontWeight: 500 }}>{label}</div>
        {desc && <div style={{ fontSize: 8, color: t.muted, marginTop: 1 }}>{desc}</div>}
      </div>
      <div style={{ flexShrink: 0, marginLeft: 12 }}>{children}</div>
    </div>
  );
}

function Toggle({ value, onChange, color }: { value: boolean; onChange: (v: boolean) => void; color?: string }) {
  const { t } = useJammerTheme();
  const c = color ?? t.accent;
  return (
    <button onClick={() => onChange(!value)} style={{
      width: 36, height: 18, borderRadius: 9,
      border: `1px solid ${value ? c + "60" : t.muted + "30"}`,
      background: value ? `${c}25` : "transparent",
      cursor: "pointer", position: "relative", transition: "all 0.25s",
      boxShadow: value ? `0 0 8px ${c}30` : "none",
    }}>
      <span style={{
        position: "absolute", top: 2, left: value ? 18 : 2,
        width: 12, height: 12, borderRadius: "50%",
        background: value ? "#fff" : t.muted, transition: "left 0.25s",
      }} />
    </button>
  );
}

function TextInput({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const { t } = useJammerTheme();
  return (
    <input value={value} onChange={e => onChange(e.target.value)} placeholder={placeholder}
      style={{
        background: `${t.accent}08`, border: `1px solid ${t.border}`,
        borderRadius: 5, padding: "4px 8px", color: t.text, fontSize: 9,
        fontFamily: "monospace", outline: "none", width: 140,
      }}
    />
  );
}

function Select({ value, options, onChange }: { value: string; options: string[]; onChange: (v: string) => void }) {
  const { t } = useJammerTheme();
  return (
    <select value={value} onChange={e => onChange(e.target.value)} style={{
      background: t.panel, border: `1px solid ${t.border}`,
      borderRadius: 5, padding: "4px 8px", color: t.text, fontSize: 9,
      cursor: "pointer", outline: "none",
    }}>
      {options.map(o => <option key={o} value={o}>{o}</option>)}
    </select>
  );
}

export default function SystemSettingsSection() {
  const { t, mode, toggle } = useJammerTheme();

  // Network
  const [wsHost,    setWsHost]    = useState("localhost");
  const [wsPort,    setWsPort]    = useState("8000");
  const [apiKey,    setApiKey]    = useState("••••••••••••••••");
  const [tlsEnabled, setTls]      = useState(true);
  const [autoRecon, setAutoRecon] = useState(true);

  // Radar
  const [radarRange,  setRadarRange]  = useState("20");
  const [scanRate,    setScanRate]    = useState("12");
  const [radarMode,   setRadarMode]   = useState("ACTIVE");
  const [clutter,     setClutter]     = useState(true);
  const [mtiFilt,     setMtiFilt]     = useState(true);

  // RF Scanner
  const [scanStart,   setScanStart]   = useState("3");
  const [scanEnd,     setScanEnd]     = useState("18000");
  const [dwellMs,     setDwellMs]     = useState("10");
  const [threshold,   setThreshold]   = useState("-90");
  const [autoClass,   setAutoClass]   = useState(true);

  // Security
  const [mfaEnabled,  setMfa]         = useState(true);
  const [auditLog,    setAuditLog]    = useState(true);
  const [encComms,    setEncComms]    = useState(true);
  const [clearance,   setClearance]   = useState("SECRET");

  // Simulation
  const [simMode,     setSimMode]     = useState(true);
  const [simRate,     setSimRate]     = useState("500");
  const [hwMode,      setHwMode]      = useState(false);

  const [saved, setSaved] = useState(false);
  const handleSave = () => { setSaved(true); setTimeout(() => setSaved(false), 2000); };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, height: "100%", overflowY: "auto" }}>

      {/* Save bar */}
      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <button onClick={handleSave} style={{
          padding: "7px 20px", borderRadius: 6, fontSize: 10, fontWeight: 700,
          border: `1px solid ${t.green}60`, background: `${t.green}15`,
          color: t.green, cursor: "pointer",
        }}>💾 SAVE CONFIGURATION</button>
        <button style={{ padding: "7px 14px", borderRadius: 6, fontSize: 10, fontWeight: 700, border: `1px solid ${t.orange}50`, background: `${t.orange}10`, color: t.orange, cursor: "pointer" }}>
          📤 EXPORT CONFIG
        </button>
        <button style={{ padding: "7px 14px", borderRadius: 6, fontSize: 10, fontWeight: 700, border: `1px solid ${t.accent}50`, background: `${t.accent}10`, color: t.accent, cursor: "pointer" }}>
          📥 IMPORT CONFIG
        </button>
        {saved && <span style={{ fontSize: 9, color: t.green, fontWeight: 700 }}>✓ SAVED</span>}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>

        {/* Theme */}
        <Panel title="Display & Theme" accent={t.accent}>
          <SettingRow label="Theme Mode" desc="Dark = tactical HUD, Light = aerospace console">
            <div style={{ display: "flex", gap: 4 }}>
              {(["dark","light"] as const).map(m => (
                <button key={m} onClick={() => mode !== m && toggle()} style={{
                  padding: "4px 12px", borderRadius: 5, fontSize: 9, fontWeight: 700,
                  border: `1px solid ${mode === m ? t.accent + "80" : t.darkBorder}`,
                  background: mode === m ? `${t.accent}20` : "transparent",
                  color: mode === m ? t.accent : t.muted, cursor: "pointer",
                }}>{m.toUpperCase()}</button>
              ))}
            </div>
          </SettingRow>
          <SettingRow label="Telemetry Rate (ms)" desc="WebSocket update interval">
            <Select value={simRate} options={["100","250","500","1000"]} onChange={setSimRate} />
          </SettingRow>
          <SettingRow label="Alert Threshold" desc="Minimum threat level for alerts">
            <Select value="MEDIUM" options={["LOW","MEDIUM","HIGH","CRITICAL"]} onChange={() => {}} />
          </SettingRow>
          <SettingRow label="Animations" desc="Enable tactical UI animations">
            <Toggle value={true} onChange={() => {}} />
          </SettingRow>
        </Panel>

        {/* Network */}
        <Panel title="Network Configuration" accent={t.green}>
          <SettingRow label="Backend Host" desc="FastAPI server hostname">
            <TextInput value={wsHost} onChange={setWsHost} placeholder="localhost" />
          </SettingRow>
          <SettingRow label="Backend Port" desc="API + WebSocket port">
            <TextInput value={wsPort} onChange={setWsPort} placeholder="8000" />
          </SettingRow>
          <SettingRow label="API Key" desc="Authentication token">
            <TextInput value={apiKey} onChange={setApiKey} placeholder="••••••••" />
          </SettingRow>
          <SettingRow label="TLS Encryption" desc="Secure WebSocket (wss://)">
            <Toggle value={tlsEnabled} onChange={setTls} color={t.green} />
          </SettingRow>
          <SettingRow label="Auto-Reconnect" desc="Reconnect on connection loss">
            <Toggle value={autoRecon} onChange={setAutoRecon} />
          </SettingRow>
        </Panel>

        {/* Radar Settings */}
        <Panel title="Radar Settings" accent="#a78bfa">
          <SettingRow label="Max Range (km)" desc="Radar detection radius">
            <TextInput value={radarRange} onChange={setRadarRange} placeholder="20" />
          </SettingRow>
          <SettingRow label="Scan Rate (RPM)" desc="Antenna rotation speed">
            <TextInput value={scanRate} onChange={setScanRate} placeholder="12" />
          </SettingRow>
          <SettingRow label="Radar Mode" desc="Active/Passive/Hybrid">
            <Select value={radarMode} options={["ACTIVE","PASSIVE","HYBRID"]} onChange={setRadarMode} />
          </SettingRow>
          <SettingRow label="Clutter Suppression" desc="Ground clutter filter">
            <Toggle value={clutter} onChange={setClutter} color="#a78bfa" />
          </SettingRow>
          <SettingRow label="MTI Filter" desc="Moving target indicator">
            <Toggle value={mtiFilt} onChange={setMtiFilt} color="#a78bfa" />
          </SettingRow>
        </Panel>

        {/* RF Scanner */}
        <Panel title="RF Scanner Settings" accent={t.orange}>
          <SettingRow label="Scan Start (MHz)" desc="Lower frequency bound">
            <TextInput value={scanStart} onChange={setScanStart} placeholder="3" />
          </SettingRow>
          <SettingRow label="Scan End (MHz)" desc="Upper frequency bound">
            <TextInput value={scanEnd} onChange={setScanEnd} placeholder="18000" />
          </SettingRow>
          <SettingRow label="Dwell Time (ms)" desc="Time per frequency step">
            <TextInput value={dwellMs} onChange={setDwellMs} placeholder="10" />
          </SettingRow>
          <SettingRow label="Detection Threshold (dBm)" desc="Minimum signal power">
            <TextInput value={threshold} onChange={setThreshold} placeholder="-90" />
          </SettingRow>
          <SettingRow label="Auto-Classification" desc="AI signal classifier">
            <Toggle value={autoClass} onChange={setAutoClass} color={t.orange} />
          </SettingRow>
        </Panel>

        {/* Security */}
        <Panel title="Security & Access Control" accent={t.red}>
          <SettingRow label="Multi-Factor Auth" desc="Require MFA for operator login">
            <Toggle value={mfaEnabled} onChange={setMfa} color={t.red} />
          </SettingRow>
          <SettingRow label="Audit Logging" desc="Log all operator actions">
            <Toggle value={auditLog} onChange={setAuditLog} color={t.red} />
          </SettingRow>
          <SettingRow label="Encrypted Comms" desc="AES-256 command encryption">
            <Toggle value={encComms} onChange={setEncComms} color={t.red} />
          </SettingRow>
          <SettingRow label="Clearance Level" desc="Minimum operator clearance">
            <Select value={clearance} options={["UNCLASSIFIED","CONFIDENTIAL","SECRET","TOP SECRET"]} onChange={setClearance} />
          </SettingRow>
          <SettingRow label="Session Timeout (min)" desc="Auto-logout after inactivity">
            <Select value="30" options={["5","15","30","60","120"]} onChange={() => {}} />
          </SettingRow>
        </Panel>

        {/* Simulation / Hardware */}
        <Panel title="Operation Mode" accent={t.green}>
          <SettingRow label="Simulation Mode" desc="Use simulated telemetry data">
            <Toggle value={simMode} onChange={v => { setSimMode(v); if (v) setHwMode(false); }} color={t.green} />
          </SettingRow>
          <SettingRow label="Real Hardware Mode" desc="Connect to physical EW hardware">
            <Toggle value={hwMode} onChange={v => { setHwMode(v); if (v) setSimMode(false); }} color={t.orange} />
          </SettingRow>
          <SettingRow label="Hardware Interface" desc="Serial/Ethernet/USB">
            <Select value="ETHERNET" options={["ETHERNET","SERIAL","USB","FIBER"]} onChange={() => {}} />
          </SettingRow>
          <SettingRow label="Hardware Address" desc="Device IP or COM port">
            <TextInput value="192.168.1.100" onChange={() => {}} placeholder="192.168.1.100" />
          </SettingRow>
          <div style={{ padding: "8px 0" }}>
            <div style={{
              padding: "8px 12px", borderRadius: 6,
              background: simMode ? `${t.green}10` : `${t.orange}10`,
              border: `1px solid ${simMode ? t.green + "40" : t.orange + "40"}`,
              fontSize: 9, color: simMode ? t.green : t.orange, fontWeight: 700,
            }}>
              {simMode ? "✓ SIMULATION MODE ACTIVE — Using synthetic telemetry" : "⚡ HARDWARE MODE ACTIVE — Connected to physical device"}
            </div>
          </div>
        </Panel>
      </div>
    </div>
  );
}
