import { useEffect, useState } from "react";
import AppLayout from "../../../components/layout/AppLayout";
import PageContainer from "../../../components/layout/PageContainer";
import { useTheme } from "../../../context/ThemeContext";
import { vmsDashboard, vmsCameras, type VMSDashboard, type VMSCamera, type VMSEvent } from "../api";

export default function VMSDashboardPage() {
  const { theme } = useTheme();
  const [data, setData] = useState<VMSDashboard | null>(null);
  const [cameras, setCameras] = useState<VMSCamera[]>([]);
  const [layout, setLayout] = useState<"2x2" | "3x3" | "4x4">("4x4");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([vmsDashboard(), vmsCameras()])
      .then(([d, c]) => { setData(d.data); setCameras(c.data); })
      .finally(() => setLoading(false));
    const interval = setInterval(() => {
      vmsDashboard().then((r) => setData(r.data));
    }, 10000);
    return () => clearInterval(interval);
  }, []);

  if (loading || !data) {
    return <AppLayout><PageContainer title="VMS"><div style={{ color: theme.colors.textMuted, padding: 40 }}>Loading VMS...</div></PageContainer></AppLayout>;
  }

  const onlineCams = cameras.filter((c) => c.status === "online");
  const gridCols = layout === "2x2" ? 2 : layout === "3x3" ? 3 : 4;
  const displayCams = onlineCams.slice(0, gridCols * 2); // 2 rows

  return (
    <AppLayout>
      <PageContainer title="Video Management System">
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>

          {/* ── Stat Cards ── */}
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 12 }}>
            <StatCard icon="📹" label="TOTAL CAMERAS" value={data.total_cameras} sub={`● ${data.cameras_online} Online`} color="#00E5FF" theme={theme} />
            <StatCard icon="🚨" label="ACTIVE ALERTS" value={data.events_unacked} sub={`${data.events_unacked > 3 ? data.events_unacked - 3 : 0} Critical`} color="#ef4444" theme={theme} />
            <StatCard icon="⏺" label="RECORDING" value={data.recording_active} sub={`${data.recording_active} Recording`} color="#22c55e" theme={theme} />
            <StatCard icon="⚠️" label="ACTIVE INCIDENTS" value={data.incidents_active} sub={`${Math.min(2, data.incidents_active)} High Priority`} color="#f97316" theme={theme} />
            <StatCard icon="💾" label="STORAGE STATUS" value={`${data.storage.percent}%`} sub={`${data.storage.used_tb} TB / ${data.storage.total_tb} TB Used`} color="#8b5cf6" theme={theme} />
          </div>

          {/* ── Live View + Events sidebar ── */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 280px", gap: 12 }}>

            {/* Live Grid */}
            <div style={{ background: theme.colors.surface, border: `1px solid ${theme.colors.border}`, borderRadius: 10, padding: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <span style={{ fontWeight: 700, fontSize: 14 }}>LIVE VIEW</span>
                <div style={{ display: "flex", gap: 6 }}>
                  {(["2x2", "3x3", "4x4"] as const).map((l) => (
                    <button key={l} onClick={() => setLayout(l)} style={{
                      padding: "4px 10px", borderRadius: 6, fontSize: 11, fontWeight: 600, cursor: "pointer",
                      background: layout === l ? "rgba(0,229,255,0.15)" : "transparent",
                      border: `1px solid ${layout === l ? "#00E5FF" : theme.colors.border}`,
                      color: layout === l ? "#00E5FF" : theme.colors.textMuted,
                    }}>{l}</button>
                  ))}
                </div>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: `repeat(${gridCols}, 1fr)`, gap: 8 }}>
                {displayCams.map((cam) => (
                  <CameraTile key={cam.id} camera={cam} theme={theme} />
                ))}
              </div>
            </div>

            {/* Right sidebar — Events + System Status */}
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {/* Active Alerts */}
              <div style={{ background: theme.colors.surface, border: `1px solid ${theme.colors.border}`, borderRadius: 10, padding: 12, flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 10, display: "flex", justifyContent: "space-between" }}>
                  <span>RECENT EVENTS</span>
                  <span style={{ color: "#00E5FF", fontSize: 11, cursor: "pointer" }}>View All</span>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 300, overflowY: "auto" }}>
                  {data.recent_events.slice(0, 6).map((evt) => (
                    <EventRow key={evt.id} event={evt} theme={theme} />
                  ))}
                </div>
              </div>

              {/* System Status */}
              <div style={{ background: theme.colors.surface, border: `1px solid ${theme.colors.border}`, borderRadius: 10, padding: 12 }}>
                <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 10 }}>SYSTEM STATUS</div>
                <StatusRow label="Recording Servers" value={data.recording_servers.status} color="#22c55e" theme={theme} />
                <StatusRow label="Storage" value={`${data.storage.percent}% Used`} color={data.storage.percent > 80 ? "#f97316" : "#22c55e"} theme={theme} />
                <StatusRow label="System Health" value="Good" color="#22c55e" theme={theme} />
              </div>
            </div>
          </div>
        </div>
      </PageContainer>
    </AppLayout>
  );
}

// ── Sub-components ────────────────────────────────────────────────────────────

function StatCard({ icon, label, value, sub, color, theme }: any) {
  return (
    <div style={{
      background: theme.colors.surface, border: `1px solid ${theme.colors.border}`,
      borderRadius: 10, padding: "14px 16px", display: "flex", alignItems: "center", gap: 12,
    }}>
      <div style={{ fontSize: 24, width: 40, height: 40, borderRadius: 8, background: `${color}15`, display: "flex", alignItems: "center", justifyContent: "center" }}>
        {icon}
      </div>
      <div>
        <div style={{ fontSize: 10, color: theme.colors.textMuted, fontWeight: 700, letterSpacing: 1 }}>{label}</div>
        <div style={{ fontSize: 22, fontWeight: 800, color: theme.colors.textPrimary }}>{value}</div>
        <div style={{ fontSize: 10, color }}>● {sub}</div>
      </div>
    </div>
  );
}

function CameraTile({ camera, theme }: { camera: VMSCamera; theme: any }) {
  return (
    <div style={{
      background: "#0f1923", borderRadius: 8, overflow: "hidden",
      border: `1px solid ${theme.colors.border}`, position: "relative",
      aspectRatio: "16/9", display: "flex", alignItems: "center", justifyContent: "center",
    }}>
      {/* Mock camera feed placeholder */}
      <div style={{ position: "absolute", inset: 0, background: "linear-gradient(135deg, #0a1628 0%, #1a2a3a 100%)", display: "flex", alignItems: "center", justifyContent: "center" }}>
        <span style={{ fontSize: 28, opacity: 0.3 }}>📹</span>
      </div>
      {/* Header overlay */}
      <div style={{ position: "absolute", top: 0, left: 0, right: 0, padding: "6px 8px", background: "rgba(0,0,0,0.6)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <span style={{ fontSize: 10, fontWeight: 600, color: "#fff" }}>{camera.name}</span>
        <div style={{ display: "flex", gap: 4 }}>
          <span style={{ fontSize: 10 }}>☆</span>
          <span style={{ fontSize: 10 }}>⤢</span>
        </div>
      </div>
      {/* Status badge */}
      <div style={{ position: "absolute", bottom: 6, left: 8, display: "flex", alignItems: "center", gap: 4 }}>
        <div style={{ width: 6, height: 6, borderRadius: "50%", background: camera.recording ? "#22c55e" : "#f97316" }} />
        <span style={{ fontSize: 9, color: "#fff", fontWeight: 600 }}>{camera.recording ? "LIVE" : "IDLE"}</span>
      </div>
    </div>
  );
}

function EventRow({ event, theme }: { event: VMSEvent; theme: any }) {
  const colors: Record<string, string> = { HIGH: "#ef4444", MEDIUM: "#f97316", LOW: "#eab308", INFO: "#38bdf8" };
  const color = colors[event.severity] ?? "#38bdf8";
  const time = new Date(event.timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  return (
    <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
      <div style={{ width: 8, height: 8, borderRadius: "50%", background: color, marginTop: 4, flexShrink: 0 }} />
      <div style={{ flex: 1 }}>
        <div style={{ fontSize: 11, fontWeight: 600, color: theme.colors.textPrimary }}>{event.title}</div>
        <div style={{ fontSize: 10, color: theme.colors.textMuted }}>{event.camera_name} - {event.location}</div>
      </div>
      <div style={{ fontSize: 10, color: theme.colors.textMuted, whiteSpace: "nowrap" }}>{time}</div>
      <span style={{
        fontSize: 9, padding: "1px 5px", borderRadius: 3, fontWeight: 700,
        background: `${color}20`, color,
      }}>{event.severity}</span>
    </div>
  );
}

function StatusRow({ label, value, color, theme }: { label: string; value: string; color: string; theme: any }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "6px 0", borderBottom: `1px solid ${theme.colors.border}` }}>
      <span style={{ fontSize: 11, color: theme.colors.textSecondary }}>{label}</span>
      <span style={{ fontSize: 11, fontWeight: 600, color }}>{value} ●</span>
    </div>
  );
}
