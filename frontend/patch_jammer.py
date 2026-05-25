"""
patch_jammer.py
Patches the Jammer Dashboard layout and panel sizes for compact tactical display.
Run from: frontend/
"""
import re, os

def patch(path, old, new, label):
    content = open(path, encoding='utf-8').read()
    if old not in content:
        print(f'  SKIP {label}: pattern not found in {path}')
        return
    content = content.replace(old, new, 1)
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(content)
    print(f'  OK   {label}')

# ── 1. JammerDashboard: replace the return block with 2-column layout ─────────
DASH = 'src/components/jammer/JammerDashboard.tsx'
OLD_RETURN = '''  return (
    <div style={{ width:"100vw", height:"100vh", background:t.bg, display:"flex", flexDirection:"column", overflow:"hidden", fontFamily:"\'Inter\',system-ui,sans-serif", color:t.text, transition:"background 0.3s,color 0.3s" }}>
      <JammerHeader telemetry={telemetry} connected={connected} themeMode={mode} onThemeToggle={toggle} />
      <div style={{ flex:1, display:"flex", overflow:"hidden" }}>
        <JammerSideNav active={activeSection} onSelect={setActiveSection} theme={t} />
        <main style={{ flex:1, overflowY:"auto", padding:"8px 10px", display:"flex", flexDirection:"column", gap:8 }}>
          {actionMsg && (
            <div style={{ position:"fixed", top:52, right:20, zIndex:999, background:t.accent+"20", border:"1px solid "+t.accent, borderRadius:6, padding:"6px 14px", color:t.accent, fontSize:11, fontWeight:700 }}>
              {actionMsg}
            </div>
          )}
          <div style={{ display:"grid", gridTemplateColumns:"0.75fr 1fr 1.2fr 1fr", gap:8 }}>
            <JammerStatusCard telemetry={telemetry} />
            <QuickActionsPanel onAction={handleAction} />
            <PowerControlPanel telemetry={telemetry} bands={bands} />
            <SystemHealthPanel health={health} />
          </div>
          <div style={{ display:"grid", gridTemplateColumns:"2.2fr 1fr", gap:8, alignItems:"stretch" }}>
            <WaveformPanel telemetry={telemetry} />
            <ThreatRadarPanel telemetry={telemetry} />
          </div>
          <div style={{ display:"grid", gridTemplateColumns:"2.2fr 1fr", gap:8 }}>
            <SpectrumPanel telemetry={telemetry} />
            <SignalMetricsPanel telemetry={telemetry} />
          </div>
          <div style={{ display:"grid", gridTemplateColumns:"1.6fr 1fr", gap:8 }}>
            <FrequencyBandsPanel bands={bands} onUpdate={handleBandUpdate} loading={bandsLoading} />
            <JammingModesPanel modes={modes} onToggle={handleToggleMode} theme={t} />
          </div>
        </main>
      </div>
      <JammerFooter theme={t} />
    </div>
  );'''

NEW_RETURN = '''  return (
    <div style={{ width:"100vw", height:"100vh", background:t.bg, display:"flex", flexDirection:"column", overflow:"hidden", fontFamily:"\'Inter\',system-ui,sans-serif", color:t.text, transition:"background 0.3s,color 0.3s" }}>
      <JammerHeader telemetry={telemetry} connected={connected} themeMode={mode} onThemeToggle={toggle} />
      <div style={{ flex:1, display:"flex", overflow:"hidden" }}>
        <JammerSideNav active={activeSection} onSelect={setActiveSection} theme={t} />

        {/* ── Main content: scrollable but dense ─────────────────────────── */}
        <main style={{ flex:1, overflowY:"auto", padding:"6px 8px", display:"flex", flexDirection:"column", gap:6 }}>
          {actionMsg && (
            <div style={{ position:"fixed", top:48, right:16, zIndex:999, background:t.accent+"20", border:"1px solid "+t.accent, borderRadius:5, padding:"5px 12px", color:t.accent, fontSize:10, fontWeight:700 }}>
              {actionMsg}
            </div>
          )}

          {/* ROW 1 — top status bar */}
          <div style={{ display:"grid", gridTemplateColumns:"0.7fr 0.9fr 1.1fr 0.9fr", gap:6, flexShrink:0 }}>
            <JammerStatusCard telemetry={telemetry} />
            <QuickActionsPanel onAction={handleAction} />
            <PowerControlPanel telemetry={telemetry} bands={bands} />
            <SystemHealthPanel health={health} />
          </div>

          {/* ROW 2 — two-column tactical layout */}
          <div style={{ display:"grid", gridTemplateColumns:"1.85fr 1fr", gap:6 }}>

            {/* LEFT: Waveform + Spectrum + Frequency Bands */}
            <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
              <WaveformPanel telemetry={telemetry} />
              <SpectrumPanel telemetry={telemetry} />
              <FrequencyBandsPanel bands={bands} onUpdate={handleBandUpdate} loading={bandsLoading} />
            </div>

            {/* RIGHT: Threat Radar + Signal Metrics + Jamming Modes */}
            <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
              <ThreatRadarPanel telemetry={telemetry} />
              <SignalMetricsPanel telemetry={telemetry} />
              <JammingModesPanel modes={modes} onToggle={handleToggleMode} theme={t} />
            </div>

          </div>
        </main>
      </div>
      <JammerFooter theme={t} />
    </div>
  );'''

patch(DASH, OLD_RETURN, NEW_RETURN, 'Dashboard 2-column layout')

# ── 2. WaveformPanel: reduce canvas height 130→100 ────────────────────────────
WAVE = 'src/components/jammer/WaveformPanel.tsx'
patch(WAVE,
    'width={900}\n          height={130}\n          onMouseMove={onMouseMove}\n          onMouseLeave={onMouseLeave}\n          style={{ width: "100%", height: 130,',
    'width={900}\n          height={100}\n          onMouseMove={onMouseMove}\n          onMouseLeave={onMouseLeave}\n          style={{ width: "100%", height: 100,',
    'Waveform canvas 130→100')

# ── 3. WaveformPanel: collapse legend into one compact line ───────────────────
patch(WAVE,
    '''      {/* ── Legend ─────────────────────────────────────────────────────────── */}
      <div style={{ display: "flex", gap: 16, alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <div style={{ width: 20, height: 2, background: ORANGE, boxShadow: `0 0 4px ${ORANGE}` }} />
          <span style={{ fontSize: 9, color: MUTED, letterSpacing: "0.5px" }}>RF INTERFERENCE</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
          <div style={{ width: 20, height: 2, background: CYAN, boxShadow: `0 0 4px ${CYAN}` }} />
          <span style={{ fontSize: 9, color: MUTED, letterSpacing: "0.5px" }}>NOISE FLOOR</span>
        </div>
        <div style={{ marginLeft: "auto", fontSize: 9, color: MUTED }}>
          UPDATE: 60fps · POINTS: 256
        </div>
      </div>''',
    '''      {/* ── Legend (compact) ─────────────────────────────────────────────── */}
      <div style={{ display: "flex", gap: 12, alignItems: "center" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <div style={{ width: 14, height: 2, background: ORANGE, boxShadow: `0 0 3px ${ORANGE}` }} />
          <span style={{ fontSize: 8, color: MUTED }}>RF INTERFERENCE</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
          <div style={{ width: 14, height: 2, background: CYAN, boxShadow: `0 0 3px ${CYAN}` }} />
          <span style={{ fontSize: 8, color: MUTED }}>NOISE FLOOR</span>
        </div>
      </div>''',
    'Waveform legend compact')

# ── 4. FrequencyBandsPanel: compact BandRow padding ──────────────────────────
BANDS = 'src/components/jammer/FrequencyBandsPanel.tsx'
patch(BANDS,
    'padding: "12px 16px", borderRadius: 8,',
    'padding: "6px 10px", borderRadius: 6,',
    'BandRow padding 12→6')

patch(BANDS,
    'marginBottom: 10, paddingLeft:',
    'marginBottom: 6, paddingLeft:',
    'BandRow marginBottom 10→6')

patch(BANDS,
    'fontSize: 12, fontWeight: 800, color: band.is_enabled ? col : C.muted, letterSpacing: "1px"',
    'fontSize: 11, fontWeight: 800, color: band.is_enabled ? col : C.muted, letterSpacing: "0.5px"',
    'BandRow font size 12→11')

patch(BANDS,
    'fontSize: 14, fontWeight: 800, color: band.is_enabled ? col : C.muted, letterSpacing: "0.5px"',
    'fontSize: 12, fontWeight: 800, color: band.is_enabled ? col : C.muted, letterSpacing: "0.5px"',
    'BandRow power% font 14→12')

# Compact the panel outer padding
patch(BANDS,
    'padding: "10px 12px", display: "flex", flexDirection: "column", gap: 10',
    'padding: "8px 10px", display: "flex", flexDirection: "column", gap: 6',
    'FrequencyBandsPanel outer padding')

# Compact band row gap
patch(BANDS,
    'display: "flex", flexDirection: "column", gap: 5 }}>',
    'display: "flex", flexDirection: "column", gap: 3 }}>',
    'Band rows gap 5→3')

# ── 5. ThreatRadarPanel: reduce canvas resolution ────────────────────────────
RADAR = 'src/components/jammer/ThreatRadarPanel.tsx'
patch(RADAR,
    'width={300}\n        height={300}',
    'width={240}\n        height={240}',
    'Radar canvas 300→240')

# ── 6. SpectrumPanel: already 80px, just compact outer padding ───────────────
SPEC = 'src/components/jammer/SpectrumPanel.tsx'
patch(SPEC,
    'borderRadius: 10, padding: 16,',
    'borderRadius: 8, padding: "8px 10px",',
    'SpectrumPanel padding')

print('\nAll patches applied.')

# Verify dashboard
content = open(DASH, encoding='utf-8').read()
checks = [
    ('2-column grid', '1.85fr 1fr'),
    ('theme={t} SideNav', 'theme={t}'),
    ('JammerErrorBoundary', 'JammerErrorBoundary'),
    ('gap:6 main', 'gap:6'),
]
for label, check in checks:
    print(f'  {label}: {"OK" if check in content else "MISSING"}')
