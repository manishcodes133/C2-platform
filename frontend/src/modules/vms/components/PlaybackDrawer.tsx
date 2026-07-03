/**
 * Playback Drawer
 * ===============
 * Right-side slide-out drawer for camera playback with timeline,
 * transport controls, export/snapshot/bookmark.
 */
 
import { useState, useMemo } from "react";
import {
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Rewind,
  FastForward,
  Download,
  Camera,
  Bookmark,
  X,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import type { VMSCamera } from "../api";
import axios from "axios";
import { vmsCreateExport } from "../api";
 
const SPEEDS = [0.25, 0.5, 1, 2, 4, 8];
 
/** Generate mock event markers for the timeline */
function generateMockEvents(date: Date) {
  const events: { time: number; type: string; color: string }[] = [];
  const baseHour = 9;
  for (let i = 0; i < 6; i++) {
    const hour = baseHour + i * 0.8 + Math.random() * 1.5;
    events.push({
      time: hour,
      type: i % 2 === 0 ? "motion" : "intrusion",
      color: i % 2 === 0 ? "#FFB020" : "#FF3B3B",
    });
  }
  return events;
}
 
export default function PlaybackDrawer({
  camera,
  cameras,
  onSelectCamera,
  onClose,
}: {
  camera: VMSCamera;
  cameras: VMSCamera[];
  onSelectCamera: (id: string) => void;
  onClose: () => void;
}) {
  const { theme } = useTheme();
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [time, setTime] = useState(10.5); // hours from midnight (10:30)
 
  const events = useMemo(() => generateMockEvents(new Date(date)), [date]);
 
  const [exportStartDate, setExportStartDate] = useState(date);
  const [exportEndDate, setExportEndDate] = useState(date);
 
  const [exportStartTime, setExportStartTime] = useState("10:00");
  const [exportEndTime, setExportEndTime] = useState("10:30");
 
  const [exportLoading, setExportLoading] = useState(false);
 
  const formatTime = (h: number) => {
    const hours = Math.floor(h);
    const mins = Math.round((h - hours) * 60);
    return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:00`;
  };
 
  const jumpFrame = (delta: number) => {
    setTime((t) => Math.max(0, Math.min(24, t + delta / 3600))); // delta in seconds
  };
 
  // const exportClip = async () => {
  //   try {
  //     setExportLoading(true);
 
  //     // Convert selected date & time to Unix timestamps
  //     const startTime = Math.floor(
  //       new Date(`${exportStartDate}T${exportStartTime}:00`).getTime() / 1000,
  //     );
 
  //     const endTime = Math.floor(
  //       new Date(`${exportEndDate}T${exportEndTime}:00`).getTime() / 1000,
  //     );
 
  //     // This is the payload/format your backend expects
  //     const exportId = `${camera.id}?cameraId=${camera.id}&startTime=${startTime}&EndTime=${endTime}&fileFormat=mp4`;
 
  //     const { data } = await vmsCreateExport(
  //       camera.id,
  //       startTime.toString(),
  //       endTime.toString(),
  //       "mp4",
  //     );
 
  //     console.log(data);
  //     console.log(typeof data);
  //   } catch (error) {
  //     console.error("Export failed:", error);
  //     alert("Unable to export clip");
  //   } finally {
  //     setExportLoading(false);
  //   }
  // };

  const exportClip = async () => {
  try {
    setExportLoading(true);

    const startTime = Math.floor(
      new Date(`${exportStartDate}T${exportStartTime}:00`).getTime() / 1000
    );

    const endTime = Math.floor(
      new Date(`${exportEndDate}T${exportEndTime}:00`).getTime() / 1000
    );

    const { data } = await vmsCreateExport(
      camera.id,
      startTime.toString(),
      endTime.toString(),
      "mp4"
    );

    console.log(data);

    // if (data.IsSuccess && data.ExportedVideoUrl) {
    //   const link = document.createElement("a");
    //   link.href = data.ExportedVideoUrl;
    //   link.download = `${camera.name}_${data.ExportId}.mp4`; // optional
    //   document.body.appendChild(link);
    //   link.click();
    //   document.body.removeChild(link);


    // if (data.IsSuccess && data.ExportedVideoUrl) {
    //   const response = await fetch(data.ExportedVideoUrl);

    //   if (!response.ok) {
    //     throw new Error("Failed to download file");
    //   }

    //   const blob = await response.blob();
    //   const url = window.URL.createObjectURL(blob);

    //   const link = document.createElement("a");
    //   link.href = url;
    //   link.download = `${data.ExportId}.mp4`;

    //   document.body.appendChild(link);
    //   link.click();
    //   document.body.removeChild(link);

    //   window.URL.revokeObjectURL(url);


    // if (data.IsSuccess && data.ExportedVideoUrl) {
    //   const link = document.createElement("a");
    //   link.href = data.ExportedVideoUrl;
    //   link.setAttribute("download", `${data.ExportId}.mp4`);
    //   document.body.appendChild(link);
    //   link.click();
    //   document.body.removeChild(link);

    if (data.IsSuccess) {
      const downloadUrl =
        `http://localhost:8000/api/vms/download?url=` +
        encodeURIComponent(data.ExportedVideoUrl);

      window.location.href = downloadUrl;
    


    } else {
      alert(data.ErrorMessage || "Export failed");
    }
  } catch (error) {
    console.error("Export failed:", error);
    alert("Unable to export clip");
  } finally {
    setExportLoading(false);
  }
};
 
  return (
    <>
      {/* Backdrop */}
      <div
        onClick={onClose}
        style={{
          position: "fixed",
          inset: 0,
          background: "rgba(2,8,18,0.5)",
          zIndex: 900,
        }}
      />
 
      {/* Drawer */}
      <div
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          height: "100vh",
          width: 480,
          maxWidth: "94vw",
          background: theme.colors.surface,
          borderLeft: `1px solid ${theme.colors.border}`,
          boxShadow: "-12px 0 40px rgba(0,0,0,0.45)",
          zIndex: 901,
          display: "flex",
          flexDirection: "column",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "14px 18px",
            borderBottom: `1px solid ${theme.colors.border}`,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <span
            style={{
              fontSize: 14,
              fontWeight: 700,
              color: theme.colors.textPrimary,
            }}
          >
            PLAYBACK
          </span>
          <button
            onClick={onClose}
            style={{
              background: "transparent",
              border: "none",
              color: theme.colors.textMuted,
              cursor: "pointer",
              fontSize: 20,
            }}
          >
            <X size={18} />
          </button>
        </div>
 
        {/* Camera + Date selectors */}
        <div
          style={{
            padding: "12px 18px",
            display: "flex",
            gap: 10,
            borderBottom: `1px solid ${theme.colors.border}`,
          }}
        >
          <select
            value={camera.id}
            onChange={(e) => onSelectCamera(e.target.value)}
            style={{
              flex: 1,
              padding: "8px 12px",
              borderRadius: 8,
              background: theme.colors.background,
              border: `1px solid ${theme.colors.border}`,
              color: theme.colors.textPrimary,
              fontSize: 13,
            }}
          >
            {cameras.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            style={{
              padding: "8px 12px",
              borderRadius: 8,
              background: theme.colors.background,
              border: `1px solid ${theme.colors.border}`,
              color: theme.colors.textPrimary,
              fontSize: 13,
            }}
          />
          <button
            style={{
              padding: "8px 14px",
              borderRadius: 8,
              background: "rgba(0,229,255,0.12)",
              border: "1px solid #00E5FF",
              color: "#00E5FF",
              fontWeight: 600,
              fontSize: 12,
              cursor: "pointer",
            }}
          >
            LIVE
          </button>
        </div>
 
        {/* Video preview placeholder */}
        {/* <div
          style={{
            margin: "14px 18px 8px",
            aspectRatio: "16/9",
            borderRadius: 10,
            background: "linear-gradient(135deg, #0a1628 0%, #1a2a3a 100%)",
            border: `1px solid ${theme.colors.border}`,
            position: "relative",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <span style={{ fontSize: 32, opacity: 0.25 }}>📹</span>
          {/* Timestamp overlay */}
        {/* <div
            style={{
              position: "absolute",
              bottom: 8,
              left: 10,
              background: "rgba(0,0,0,0.7)",
              padding: "3px 8px",
              borderRadius: 4,
              fontSize: 11,
              fontWeight: 700,
              color: "#fff",
              fontFamily: "monospace",
            }}
          >
            {formatTime(time)}
          </div>
        </div> */}
 
        <div
          style={{
            margin: "14px 18px 8px",
            aspectRatio: "16/9",
            borderRadius: 10,
            overflow: "hidden",
            border: `1px solid ${theme.colors.border}`,
          }}
        >
          <iframe
            // src="http://localhost:8889/camera1/"
             src={`http://localhost:8889/camera_${camera.id}/`}
//  src={`http://localhost:8889/camera_65/`}
            width="100%"
            height="100%"
            allow="autoplay; fullscreen"
            style={{
              border: "none",
            }}
          />
        </div>
 
        {/* Timeline */}
        <div style={{ padding: "8px 18px" }}>
          <div
            style={{
              position: "relative",
              height: 28,
              background: theme.colors.background,
              borderRadius: 6,
              border: `1px solid ${theme.colors.border}`,
              overflow: "hidden",
            }}
          >
            {/* Recording bar (mock: 8am–6pm) */}
            <div
              style={{
                position: "absolute",
                top: 4,
                bottom: 4,
                left: `${(8 / 24) * 100}%`,
                width: `${(10 / 24) * 100}%`,
                background: "rgba(0,229,255,0.25)",
                borderRadius: 3,
              }}
            />
            {/* Event markers */}
            {events.map((ev, i) => (
              <div
                key={i}
                title={ev.type}
                style={{
                  position: "absolute",
                  top: 2,
                  bottom: 2,
                  left: `${(ev.time / 24) * 100}%`,
                  width: 4,
                  background: ev.color,
                  borderRadius: 2,
                  cursor: "pointer",
                }}
                onClick={() => setTime(ev.time)}
              />
            ))}
            {/* Playhead */}
            <div
              style={{
                position: "absolute",
                top: 0,
                bottom: 0,
                left: `${(time / 24) * 100}%`,
                width: 2,
                background: "#FF3B3B",
                boxShadow: "0 0 6px #FF3B3B",
              }}
            />
            {/* Clickable area */}
            <input
              type="range"
              min={0}
              max={24}
              step={0.01}
              value={time}
              onChange={(e) => setTime(Number(e.target.value))}
              style={{
                position: "absolute",
                inset: 0,
                width: "100%",
                height: "100%",
                opacity: 0,
                cursor: "pointer",
              }}
            />
          </div>
          {/* Hour labels */}
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              marginTop: 4,
            }}
          >
            {[0, 6, 12, 18, 24].map((h) => (
              <span
                key={h}
                style={{ fontSize: 9, color: theme.colors.textMuted }}
              >
                {String(h).padStart(2, "0")}:00
              </span>
            ))}
          </div>
        </div>
 
        {/* Timestamp display */}
        <div style={{ textAlign: "center", padding: "6px 0" }}>
          <span
            style={{
              background: "#FF3B3B",
              color: "#fff",
              padding: "4px 12px",
              borderRadius: 6,
              fontSize: 13,
              fontWeight: 700,
              fontFamily: "monospace",
            }}
          >
            {formatTime(time)}
          </span>
        </div>
 
        {/* Transport controls */}
        <div
          style={{
            padding: "10px 18px",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
          }}
        >
          <TransportBtn
            icon={<SkipBack size={16} />}
            onClick={() => jumpFrame(-30)}
            title="−30s"
            theme={theme}
          />
          <TransportBtn
            icon={<ChevronLeft size={16} />}
            onClick={() => jumpFrame(-1)}
            title="−1 frame"
            theme={theme}
          />
          <TransportBtn
            icon={<Rewind size={16} />}
            onClick={() => setSpeed((s) => Math.max(0.25, s / 2))}
            title="Slower"
            theme={theme}
          />
          <button
            onClick={() => setPlaying((p) => !p)}
            style={{
              width: 44,
              height: 44,
              borderRadius: "50%",
              background: "rgba(0,229,255,0.15)",
              border: "2px solid #00E5FF",
              color: "#00E5FF",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
            }}
          >
            {playing ? <Pause size={20} /> : <Play size={20} />}
          </button>
          <TransportBtn
            icon={<FastForward size={16} />}
            onClick={() => setSpeed((s) => Math.min(8, s * 2))}
            title="Faster"
            theme={theme}
          />
          <TransportBtn
            icon={<ChevronRight size={16} />}
            onClick={() => jumpFrame(1)}
            title="+1 frame"
            theme={theme}
          />
          <TransportBtn
            icon={<SkipForward size={16} />}
            onClick={() => jumpFrame(30)}
            title="+30s"
            theme={theme}
          />
        </div>
 
        {/* Speed display */}
        <div style={{ textAlign: "center", marginBottom: 10 }}>
          <select
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
            style={{
              padding: "4px 10px",
              borderRadius: 6,
              background: theme.colors.background,
              border: `1px solid ${theme.colors.border}`,
              color: theme.colors.textPrimary,
              fontSize: 12,
            }}
          >
            {SPEEDS.map((s) => (
              <option key={s} value={s}>
                {s}×
              </option>
            ))}
          </select>
        </div>
 
        {/* Export Clip Section */}
        <div
          style={{
            margin: "12px 18px",
            padding: 12,
            border: `1px solid ${theme.colors.border}`,
            borderRadius: 10,
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div
            style={{
              fontWeight: 600,
              color: theme.colors.textPrimary,
              fontSize: 13,
            }}
          >
            Export Video Clip
          </div>
 
          {/* Start */}
          <div
            style={{
              display: "flex",
              gap: 8,
            }}
          >
            <input
              type="date"
              value={exportStartDate}
              onChange={(e) => setExportStartDate(e.target.value)}
              style={{
                flex: 1,
                padding: 8,
                borderRadius: 6,
              }}
            />
 
            <input
              type="time"
              value={exportStartTime}
              onChange={(e) => setExportStartTime(e.target.value)}
              style={{
                flex: 1,
                padding: 8,
                borderRadius: 6,
              }}
            />
          </div>
 
          {/* End */}
          <div
            style={{
              display: "flex",
              gap: 8,
            }}
          >
            <input
              type="date"
              value={exportEndDate}
              onChange={(e) => setExportEndDate(e.target.value)}
              style={{
                flex: 1,
                padding: 8,
                borderRadius: 6,
              }}
            />
 
            <input
              type="time"
              value={exportEndTime}
              onChange={(e) => setExportEndTime(e.target.value)}
              style={{
                flex: 1,
                padding: 8,
                borderRadius: 6,
              }}
            />
          </div>
 
          {/* <button
    onClick={exportClip}
    disabled={exportLoading}
    style={{
      padding: "10px",
      borderRadius: 8,
      background: "#00E5FF",
      color: "#000",
      fontWeight: 600,
      cursor: "pointer",
      border: "none",
    }}
  >
    {exportLoading ? "Exporting..." : "Export Clip"}
  </button> */}
        </div>
 
        {/* Action buttons */}
        <div
          style={{
            padding: "12px 18px",
            borderTop: `1px solid ${theme.colors.border}`,
            display: "flex",
            justifyContent: "center",
            gap: 10,
            marginTop: "auto",
          }}
        >
          <ActionBtn
            icon={<Bookmark size={14} />}
            label="Bookmark"
            theme={theme}
          />
          <ActionBtn
            icon={<Camera size={14} />}
            label="Snapshot"
            theme={theme}
          />
          <ActionBtn
            icon={<Download size={14} />}
            label="Export Clip"
            theme={theme}
            primary
            onClick={exportClip}
          />{" "}
        </div>
      </div>
    </>
  );
}
 
function TransportBtn({
  icon,
  onClick,
  title,
  theme,
}: {
  icon: React.ReactNode;
  onClick: () => void;
  title: string;
  theme: any;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      style={{
        width: 34,
        height: 34,
        borderRadius: 8,
        background: "transparent",
        border: `1px solid ${theme.colors.border}`,
        color: theme.colors.textSecondary,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        cursor: "pointer",
      }}
    >
      {icon}
    </button>
  );
}
 
function ActionBtn({
  icon,
  label,
  theme,
  primary,
  onClick,
}: {
  icon: React.ReactNode;
  label: string;
  theme: any;
  primary?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      onClick={onClick}
      style={{
        display: "flex",
        alignItems: "center",
        gap: 6,
        padding: "8px 14px",
        borderRadius: 8,
        background: primary ? "rgba(0,229,255,0.12)" : "transparent",
        border: `1px solid ${primary ? "#00E5FF" : theme.colors.border}`,
        color: primary ? "#00E5FF" : theme.colors.textSecondary,
        fontSize: 12,
        fontWeight: 600,
        cursor: "pointer",
      }}
    >
      {icon}
      {label}
    </button>
  );
}
 