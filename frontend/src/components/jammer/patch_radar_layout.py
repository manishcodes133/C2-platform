"""
patch_radar_layout.py
Fixes Threat Radar sizing and right-column panel order.
Run from: frontend/src/components/jammer/
"""
import os

def patch(path, old, new, label):
    content = open(path, encoding='utf-8').read()
    if old not in content:
        print(f'  SKIP {label}')
        return False
    content = content.replace(old, new, 1)
    with open(path, 'w', encoding='utf-8', newline='\n') as f:
        f.write(content)
    print(f'  OK   {label}')
    return True

# ── 1. ThreatRadarPanel: fixed height instead of aspectRatio ─────────────────
patch('ThreatRadarPanel.tsx',
    'style={{ width: "100%", aspectRatio: "1", borderRadius: 6, display: "block" }}',
    'style={{ width: "100%", height: 200, borderRadius: 6, display: "block" }}',
    'Radar canvas: aspectRatio→fixed 200px height')

# ── 2. ThreatRadarPanel: reduce canvas resolution ────────────────────────────
patch('ThreatRadarPanel.tsx',
    'width={260}\n        height={260}',
    'width={220}\n        height={220}',
    'Radar canvas resolution 260→220')

# ── 3. ThreatRadarPanel: compact outer padding ───────────────────────────────
patch('ThreatRadarPanel.tsx',
    'padding: "10px 12px", display: "flex", flexDirection: "column", gap: 8',
    'padding: "8px 10px", display: "flex", flexDirection: "column", gap: 5',
    'Radar panel padding compact')

# ── 4. Dashboard: fix column ratio + right-column order ──────────────────────
DASH = 'JammerDashboard.tsx'
content = open(DASH, encoding='utf-8').read()

# Find and replace the ROW 2 block
import re
# Match from ROW 2 comment to the closing </div> of the two-column grid
pattern = r'(\s+\{/\* ROW 2.*?\*/\}\s+<div style=\{\{ display:"grid", gridTemplateColumns:"1\.85fr 1fr".*?</div>\s+</div>)'
match = re.search(pattern, content, re.DOTALL)
if match:
    old_block = match.group(0)
    new_block = '''
          {/* ROW 2 — two-column tactical layout: 2.2fr left | 0.85fr right */}
          <div style={{ display:"grid", gridTemplateColumns:"2.2fr 0.85fr", gap:6 }}>

            {/* LEFT: Waveform + Spectrum + Frequency Bands */}
            <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
              <WaveformPanel telemetry={telemetry} />
              <SpectrumPanel telemetry={telemetry} />
              <FrequencyBandsPanel bands={bands} onUpdate={handleBandUpdate} loading={bandsLoading} />
            </div>

            {/* RIGHT: Signal Metrics (top) → Radar (center) → Jamming Modes (bottom) */}
            <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
              <SignalMetricsPanel telemetry={telemetry} />
              <ThreatRadarPanel telemetry={telemetry} />
              <JammingModesPanel modes={modes} onToggle={handleToggleMode} theme={t} />
            </div>

          </div>'''
    content = content.replace(old_block, new_block, 1)
    with open(DASH, 'w', encoding='utf-8', newline='\n') as f:
        f.write(content)
    print('  OK   Dashboard ROW 2 layout (regex)')
else:
    print('  SKIP Dashboard ROW 2 (regex no match) — trying literal')
    # Literal fallback
    old_lit = '''          {/* ROW 2 — two-column tactical layout */}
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

          </div>'''
    new_lit = '''          {/* ROW 2 — two-column tactical layout: 2.2fr left | 0.85fr right */}
          <div style={{ display:"grid", gridTemplateColumns:"2.2fr 0.85fr", gap:6 }}>

            {/* LEFT: Waveform + Spectrum + Frequency Bands */}
            <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
              <WaveformPanel telemetry={telemetry} />
              <SpectrumPanel telemetry={telemetry} />
              <FrequencyBandsPanel bands={bands} onUpdate={handleBandUpdate} loading={bandsLoading} />
            </div>

            {/* RIGHT: Signal Metrics (top) -> Radar (center) -> Jamming Modes (bottom) */}
            <div style={{ display:"flex", flexDirection:"column", gap:6 }}>
              <SignalMetricsPanel telemetry={telemetry} />
              <ThreatRadarPanel telemetry={telemetry} />
              <JammingModesPanel modes={modes} onToggle={handleToggleMode} theme={t} />
            </div>

          </div>'''
    if old_lit in content:
        content = content.replace(old_lit, new_lit, 1)
        with open(DASH, 'w', encoding='utf-8', newline='\n') as f:
            f.write(content)
        print('  OK   Dashboard ROW 2 layout (literal)')
    else:
        print('  FAIL Dashboard ROW 2 — dumping current ROW 2 area:')
        idx = content.find('ROW 2')
        if idx >= 0:
            print(repr(content[idx:idx+600]))

print('\nDone.')
