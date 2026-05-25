content = open('src/components/jammer/JammerDashboard.tsx', encoding='utf-8').read()

# Find the DashboardInner function's return statement and replace it
old_return_start = '  return (\n    <div style={{ width:"100vw"'
new_return = '''  return (
    <div style={{ width:"100vw", height:"100vh", background:t.bg, display:"flex", flexDirection:"column", overflow:"hidden", fontFamily:"\'Inter\',system-ui,sans-serif", color:t.text, transition:"background 0.3s,color 0.3s" }}>
      <JammerHeader telemetry={telemetry} connected={connected} themeMode={mode} onThemeToggle={toggle} />
      <div style={{ flex:1, display:"flex", overflow:"hidden" }}>
        <JammerSideNav active={activeSection} onSelect={setActiveSection} theme={t} />
        <main style={{ flex:1, overflowY:"auto", padding:"6px 8px", display:"flex", flexDirection:"column", gap:6 }}>
          {actionMsg && (
            <div style={{ position:"fixed", top:48, right:16, zIndex:999, background:t.accent+"20", border:"1px solid "+t.accent, borderRadius:5, padding:"5px 12px", color:t.accent, fontSize:10, fontWeight:700 }}>
              {actionMsg}
            </div>
          )}
          <div style={{ display:"grid", gridTemplateColumns:"0.7fr 0.9fr 1.1fr 0.9fr", gap:6, flexShrink:0 }}>
            <JammerStatusCard telemetry={telemetry} />
            <QuickActionsPanel onAction={handleAction} />
            <PowerControlPanel telemetry={telemetry} bands={bands} />
            <SystemHealthPanel health={health} />
          </div>
          <div style={{ display:"grid", gridTemplateColumns:"1.85fr 1fr", gap:6, flex:1, minHeight:0 }}>
            <div style={{ display:"flex", flexDirection:"column", gap:6, minHeight:0 }}>
              <WaveformPanel telemetry={telemetry} />
              <SpectrumPanel telemetry={telemetry} />
              <FrequencyBandsPanel bands={bands} onUpdate={handleBandUpdate} loading={bandsLoading} />
            </div>
            <div style={{ display:"flex", flexDirection:"column", gap:6, minHeight:0 }}>
              <ThreatRadarPanel telemetry={telemetry} />
              <SignalMetricsPanel telemetry={telemetry} />
              <JammingModesPanel modes={modes} onToggle={handleToggleMode} theme={t} />
            </div>
          </div>
        </main>
      </div>
      <JammerFooter theme={t} />
    </div>
  );
}'''

# Find the start of the return block inside DashboardInner
# and the closing brace of DashboardInner
idx = content.find('  return (')
if idx == -1:
    print('ERROR: could not find return block')
    exit(1)

# Find the end: the closing } of DashboardInner (after the return)
# We look for the pattern "}\\n\\nexport default"
end_marker = '\n\nexport default function JammerDashboard'
end_idx = content.find(end_marker)
if end_idx == -1:
    print('ERROR: could not find export default')
    exit(1)

new_content = content[:idx] + new_return + content[end_idx:]

with open('src/components/jammer/JammerDashboard.tsx', 'w', encoding='utf-8', newline='\n') as f:
    f.write(new_content)

print('Written:', len(new_content), 'chars')
# Verify
for check in ['gridTemplateColumns:"1.85fr 1fr"', 'JammerErrorBoundary', 'theme={t}']:
    print(check + ':', check in new_content)
