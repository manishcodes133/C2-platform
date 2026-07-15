/**
 * PlaybackPage — Dedicated VMS Playback
 * ======================================
 * Full-page playback interface with:
 * - Left panel: Camera selection, date/time pickers, fetch recordings, recording list
 * - Center: Large video player
 * - Tabs at top to navigate back to Live View
 *
 * Flow:
 *   Select Camera → Set Date/Time → Fetch Recordings → Click Recording → Play Video
 */

import { useState, useEffect, useCallback, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import {
  Calendar,
  Clock,
  Search,
  AlertCircle,
  RefreshCw,
  Play,
} from "lucide-react";
import AppLayout from "../../../components/layout/AppLayout";
import PageContainer from "../../../components/layout/PageContainer";
import { useTheme } from "../../../context/ThemeContext";
import {
  vmsCameras,
  vmsRecordings,
  vmsPlaybackUrl,
  type VMSCamera,
  type VMSRecording,
} from "../api";
import PlaybackPlayer from "../components/PlaybackPlayer";

interface PlaybackMetadata {
  sessionId?: number | null;
  seekTimeSeconds?: number | null;
  durationMinutes?: number | null;
}

interface RecordingWithPlayback extends VMSRecording {
  playbackUrl?: string;
  metadata?: PlaybackMetadata;
  loading?: boolean;
  error?: string;
}

/**
 * Shared input style for date/time controls.
 * - colorScheme: "dark" → browser renders native picker in dark mode
 * - WebkitAppearance: "auto" → ensures native picker UI is rendered
 * - position: relative + zIndex → prevents clipping by parent containers
 */
const inputStyle = (theme: any): React.CSSProperties => ({
  width: "100%",
  padding: "9px 12px",
  borderRadius: 8,
  background: theme.colors.background,
  border: `1px solid ${theme.colors.border}`,
  color: theme.colors.textPrimary,
  fontSize: 13,
  colorScheme: "dark",
  cursor: "pointer",
  boxSizing: "border-box",
  WebkitAppearance: "auto",
  position: "relative",
  zIndex: 1,
});

export default function PlaybackPage() {
  const { theme } = useTheme();
  const navigate = useNavigate();

  // Data
  const [cameras, setCameras] = useState<VMSCamera[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>("");
  const [recordings, setRecordings] = useState<RecordingWithPlayback[]>([]);
  const [selectedRecording, setSelectedRecording] = useState<RecordingWithPlayback | null>(null);

  // UI State
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [startTime, setStartTime] = useState("00:00");
  const [endDate, setEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [endTime, setEndTime] = useState(new Date().toISOString().slice(11, 16));
  const [playbackError, setPlaybackError] = useState<string | null>(null);

  // Load cameras
  useEffect(() => {
    const fetchCameras = async () => {
      try {
        const { data } = await vmsCameras();
        setCameras(data);
        if (data.length > 0) setSelectedCameraId(data[0].id);
      } catch (err) {
        console.error("Failed to load cameras:", err);
        setError("Failed to load cameras");
      }
    };
    fetchCameras();
  }, []);

  // Fetch recordings
  const fetchRecordings = useCallback(async () => {
    if (!selectedCameraId) {
      setError("Please select a camera");
      return;
    }

    setLoading(true);
    setError(null);
    setRecordings([]);
    setSelectedRecording(null);
    setPlaybackError(null);

    try {
      const sTime = startTime.length === 5 ? `${startTime}:00` : startTime;
      const eTime = endTime.length === 5 ? `${endTime}:00` : endTime;
      const startDateTime = `${startDate}T${sTime}`;
      const endDateTime = `${endDate}T${eTime}`;

      console.log("[PlaybackPage] Fetching recordings:", {
        cameraId: selectedCameraId,
        start: startDateTime,
        end: endDateTime,
      });

      const { data } = await vmsRecordings(selectedCameraId, startDateTime, endDateTime);
      const recordingsData = Array.isArray(data) ? data : [];
      setRecordings(recordingsData);

      if (recordingsData.length === 0) {
        setError("No recordings found for the selected time range");
      }
    } catch (err) {
      const errorMsg = err instanceof Error ? err.message : "Failed to fetch recordings";
      setError(errorMsg);
      console.error("Recording fetch error:", err);
    } finally {
      setLoading(false);
    }
  }, [selectedCameraId, startDate, startTime, endDate, endTime]);

  // Load playback URL for selected recording
  const loadPlayback = useCallback(
    async (recording: RecordingWithPlayback) => {
      if (!selectedCameraId) return;

      setSelectedRecording({ ...recording, loading: true, error: undefined });
      setPlaybackError(null);

      try {
        // Use the recording's actual start/end for the playback request
        console.log("[PlaybackPage] Requesting playback:", {
          cameraId: selectedCameraId,
          start: recording.start,
          end: recording.end,
        });

        const { data } = await vmsPlaybackUrl(selectedCameraId, recording.start, recording.end);

        console.log("[PlaybackPage] Playback response:", data);

        const recordingWithUrl: RecordingWithPlayback = {
          ...recording,
          playbackUrl: data.playback_url,
          metadata: {
            sessionId: data.session_id,
            seekTimeSeconds: data.seek_time_seconds,
            durationMinutes: data.duration_minutes,
          },
          loading: false,
        };

        setSelectedRecording(recordingWithUrl);
        setPlaybackError(null);
      } catch (err: any) {
        const errorMsg =
          err?.response?.data?.detail ||
          (err instanceof Error ? err.message : "Failed to load playback URL");
        setSelectedRecording({ ...recording, loading: false, error: errorMsg });
        setPlaybackError(errorMsg);
        console.error("Playback URL fetch error:", err);
      }
    },
    [selectedCameraId],
  );

  const selectedCamera = useMemo(
    () => cameras.find((c) => c.id === selectedCameraId),
    [cameras, selectedCameraId],
  );

  const isValidDateRange = useMemo(() => {
    // Normalize time values — may be "HH:MM" or "HH:MM:SS"
    const sTime = startTime.length === 5 ? `${startTime}:00` : startTime;
    const eTime = endTime.length === 5 ? `${endTime}:00` : endTime;

    const startDt = new Date(`${startDate}T${sTime}`);
    const endDt = new Date(`${endDate}T${eTime}`);

    const startMs = startDt.getTime();
    const endMs = endDt.getTime();

    console.log("[Validation]", {
      startDate, startTime, endDate, endTime,
      constructedStart: startDt.toISOString(),
      constructedEnd: endDt.toISOString(),
      startMs, endMs,
      valid: endMs > startMs,
    });

    // Both must be valid dates and end must be strictly after start
    return !isNaN(startMs) && !isNaN(endMs) && endMs > startMs;
  }, [startDate, startTime, endDate, endTime]);

  /** Format a recording segment for display */
  const formatRecording = (rec: RecordingWithPlayback) => {
    const startDt = new Date(rec.start);
    const endDt = new Date(rec.end);
    const durationMs = endDt.getTime() - startDt.getTime();
    const durationMin = Math.round(durationMs / 60000);
    const dateStr = startDt.toLocaleDateString([], { month: "short", day: "numeric" });
    const startStr = startDt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const endStr = endDt.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
    return { dateStr, startStr, endStr, durationMin };
  };

  return (
    <AppLayout>
      <PageContainer title="Video Management System">
        <div style={{ display: "flex", flexDirection: "column", height: "calc(100vh - 120px)" }}>
          {/* Tabs */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 0,
              padding: "0 16px",
              borderBottom: `1px solid ${theme.colors.border}`,
              background: theme.colors.surface,
            }}
          >
            <button
              onClick={() => navigate("/vms/dashboard")}
              style={{
                padding: "12px 24px",
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
                background: "transparent",
                border: "none",
                borderBottom: "2px solid transparent",
                color: theme.colors.textMuted,
                transition: "all 0.2s",
              }}
            >
              Live View
            </button>
            <button
              style={{
                padding: "12px 24px",
                fontSize: 13,
                fontWeight: 700,
                cursor: "pointer",
                background: "transparent",
                border: "none",
                borderBottom: "2px solid #00E5FF",
                color: "#00E5FF",
                transition: "all 0.2s",
              }}
            >
              Playback
            </button>
          </div>

          {/* Main layout: left panel + player */}
          <div style={{ flex: 1, display: "flex", gap: 16, padding: 16, minHeight: 0 }}>
            {/* Left Control Panel */}
            <div
              style={{
                width: 320,
                background: theme.colors.surface,
                border: `1px solid ${theme.colors.border}`,
                borderRadius: 10,
                display: "flex",
                flexDirection: "column",
                flexShrink: 0,
              }}
            >
              <div
                style={{
                  padding: "12px 16px",
                  borderBottom: `1px solid ${theme.colors.border}`,
                  fontWeight: 700,
                  fontSize: 12,
                  color: theme.colors.textMuted,
                }}
              >
                PLAYBACK CONTROLS
              </div>

              <div style={{ flex: 1, overflowY: "auto", display: "flex", flexDirection: "column", gap: 12, padding: 12 }}>
                {/* Camera Selection */}
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: theme.colors.textMuted, marginBottom: 6 }}>
                    CAMERA
                  </label>
                  <select
                    value={selectedCameraId}
                    onChange={(e) => {
                      setSelectedCameraId(e.target.value);
                      setRecordings([]);
                      setSelectedRecording(null);
                      setError(null);
                    }}
                    style={{
                      ...inputStyle(theme),
                      cursor: "pointer",
                    }}
                  >
                    <option value="">Select camera...</option>
                    {cameras.map((cam) => (
                      <option key={cam.id} value={cam.id}>{cam.name}</option>
                    ))}
                  </select>
                </div>

                {/* Start Date */}
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: theme.colors.textMuted, marginBottom: 6 }}>
                    START DATE
                  </label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    onClick={(e) => (e.target as HTMLInputElement).showPicker?.()}
                    style={inputStyle(theme)}
                  />
                </div>

                {/* Start Time */}
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: theme.colors.textMuted, marginBottom: 6 }}>
                    START TIME
                  </label>
                  <input
                    type="time"
                    value={startTime}
                    step="1"
                    onChange={(e) => setStartTime(e.target.value)}
                    onClick={(e) => (e.target as HTMLInputElement).showPicker?.()}
                    style={inputStyle(theme)}
                  />
                </div>

                {/* End Date */}
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: theme.colors.textMuted, marginBottom: 6 }}>
                    END DATE
                  </label>
                  <input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    onClick={(e) => (e.target as HTMLInputElement).showPicker?.()}
                    style={inputStyle(theme)}
                  />
                </div>

                {/* End Time */}
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: theme.colors.textMuted, marginBottom: 6 }}>
                    END TIME
                  </label>
                  <input
                    type="time"
                    value={endTime}
                    step="1"
                    onChange={(e) => setEndTime(e.target.value)}
                    onClick={(e) => (e.target as HTMLInputElement).showPicker?.()}
                    style={inputStyle(theme)}
                  />
                </div>

                {/* Validation error */}
                {!isValidDateRange && (
                  <div style={{ padding: 10, background: "rgba(255,59,59,0.1)", border: "1px solid rgba(255,59,59,0.3)", borderRadius: 6, fontSize: 11, color: "#FF6B6B", display: "flex", alignItems: "center", gap: 8 }}>
                    <AlertCircle size={14} />
                    <span>End time must be after start time</span>
                  </div>
                )}

                {/* Fetch button */}
                <button
                  onClick={fetchRecordings}
                  disabled={!selectedCameraId || !isValidDateRange || loading}
                  style={{
                    padding: "10px 16px",
                    borderRadius: 8,
                    background: isValidDateRange && selectedCameraId ? "rgba(0,229,255,0.12)" : "rgba(100,100,100,0.1)",
                    border: `1px solid ${isValidDateRange && selectedCameraId ? "#00E5FF" : theme.colors.border}`,
                    color: isValidDateRange && selectedCameraId ? "#00E5FF" : theme.colors.textMuted,
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: isValidDateRange && selectedCameraId && !loading ? "pointer" : "not-allowed",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: 6,
                  }}
                >
                  {loading ? (
                    <RefreshCw size={14} style={{ animation: "spin 1s linear infinite" }} />
                  ) : (
                    <Search size={14} />
                  )}
                  {loading ? "Searching..." : "Fetch Recordings"}
                </button>

                {/* Recording List */}
                {recordings.length > 0 && (
                  <div>
                    <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: theme.colors.textMuted, marginBottom: 8 }}>
                      RECORDINGS ({recordings.length})
                    </label>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6, maxHeight: 280, overflowY: "auto" }}>
                      {recordings.map((rec, i) => {
                        const { dateStr, startStr, endStr, durationMin } = formatRecording(rec);
                        const isSelected = selectedRecording?.id === rec.id;

                        return (
                          <button
                            key={rec.id || i}
                            onClick={() => loadPlayback(rec)}
                            style={{
                              padding: "10px 12px",
                              borderRadius: 8,
                              background: isSelected ? "rgba(0,229,255,0.15)" : "transparent",
                              border: `1px solid ${isSelected ? "#00E5FF" : theme.colors.border}`,
                              color: isSelected ? "#00E5FF" : theme.colors.textSecondary,
                              fontSize: 12,
                              cursor: "pointer",
                              textAlign: "left",
                              display: "flex",
                              alignItems: "center",
                              gap: 10,
                              transition: "all 0.15s",
                            }}
                          >
                            {rec.loading ? (
                              <RefreshCw size={14} style={{ animation: "spin 1s linear infinite", flexShrink: 0 }} />
                            ) : (
                              <Play size={14} style={{ flexShrink: 0 }} />
                            )}
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontSize: 12, fontWeight: 600 }}>
                                {startStr} → {endStr}
                              </div>
                              <div style={{ fontSize: 10, color: theme.colors.textMuted, marginTop: 2 }}>
                                {dateStr} · {durationMin > 0 ? `${durationMin} min` : "< 1 min"}
                                {rec.has_motion && " · Motion"}
                              </div>
                            </div>
                            {rec.error && <AlertCircle size={12} color="#FF3B3B" style={{ flexShrink: 0 }} />}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Session metadata */}
                {selectedRecording?.metadata && selectedRecording.playbackUrl && (
                  <div style={{ padding: 10, background: "rgba(0,229,255,0.05)", border: `1px solid ${theme.colors.border}`, borderRadius: 6 }}>
                    <div style={{ fontSize: 10, fontWeight: 700, color: theme.colors.textMuted, marginBottom: 6 }}>SESSION INFO</div>
                    {selectedRecording.metadata.sessionId != null && (
                      <div style={{ fontSize: 11, color: theme.colors.textSecondary }}>Session: {selectedRecording.metadata.sessionId}</div>
                    )}
                    {selectedRecording.metadata.durationMinutes != null && (
                      <div style={{ fontSize: 11, color: theme.colors.textSecondary }}>Duration: {selectedRecording.metadata.durationMinutes.toFixed(1)} min</div>
                    )}
                    {selectedRecording.metadata.seekTimeSeconds != null && (
                      <div style={{ fontSize: 11, color: theme.colors.textSecondary }}>Seek offset: {selectedRecording.metadata.seekTimeSeconds}s</div>
                    )}
                  </div>
                )}

                {/* Empty state */}
                {!loading && recordings.length === 0 && selectedCameraId && (
                  <div style={{ padding: "20px 12px", textAlign: "center", color: theme.colors.textMuted, fontSize: 12 }}>
                    {error ? (
                      <>
                        <AlertCircle size={24} style={{ marginBottom: 8, color: "#FF3B3B", display: "block", margin: "0 auto 8px" }} />
                        <div>{error}</div>
                      </>
                    ) : (
                      'Select date/time range and click "Fetch Recordings"'
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Center Player Area */}
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 12, minWidth: 0 }}>
              {/* Title */}
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700, color: theme.colors.textPrimary }}>
                  {selectedCamera ? `${selectedCamera.name} - Playback` : "Playback"}
                </h2>
                {selectedRecording?.playbackUrl && (
                  <div style={{ fontSize: 12, color: theme.colors.textMuted }}>
                    {new Date(selectedRecording.start).toLocaleString()} → {new Date(selectedRecording.end).toLocaleString()}
                  </div>
                )}
              </div>

              {/* Player */}
              <div
                style={{
                  flex: 1,
                  background: "#000",
                  borderRadius: 10,
                  border: `1px solid ${theme.colors.border}`,
                  overflow: "hidden",
                  minHeight: 0,
                }}
              >
                {selectedRecording?.playbackUrl ? (
                  <PlaybackPlayer
                    playbackUrl={selectedRecording.playbackUrl}
                    start={new Date(selectedRecording.start)}
                    end={new Date(selectedRecording.end)}
                    autoPlay={true}
                    seekTimeSeconds={selectedRecording.metadata?.seekTimeSeconds ?? 0}
                    onError={(err) => setPlaybackError(err)}
                    style={{ height: "100%" }}
                  />
                ) : (
                  <div
                    style={{
                      height: "100%",
                      display: "flex",
                      flexDirection: "column",
                      alignItems: "center",
                      justifyContent: "center",
                      background: "linear-gradient(135deg, #0a1628 0%, #1a2a3a 100%)",
                      color: theme.colors.textMuted,
                      gap: 12,
                    }}
                  >
                    <Play size={48} />
                    <div style={{ textAlign: "center" }}>
                      <div style={{ fontWeight: 600, marginBottom: 4 }}>Select a recording to play</div>
                      <div style={{ fontSize: 12 }}>
                        Choose a camera, set date/time range, and click a recording to begin playback.
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Error bar */}
              {playbackError && (
                <div style={{ padding: "10px 14px", background: "rgba(255,59,59,0.1)", border: "1px solid rgba(255,59,59,0.3)", borderRadius: 8, display: "flex", alignItems: "center", gap: 8, fontSize: 12, color: "#FF6B6B" }}>
                  <AlertCircle size={16} />
                  <span>{playbackError}</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* TODO: For production, implement a backend proxy to avoid exposing credentials in playback URLs.
            The i2V API returns URLs with embedded auth (http://admin:admin@host/...).
            A proxy endpoint like /api/vms/playback-proxy/{session_id} should stream the content
            without exposing credentials to the frontend. */}

        <style>{`
          @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
          
          /* Ensure native date/time picker icons are visible and clickable */
          input[type="date"],
          input[type="time"] {
            -webkit-appearance: auto !important;
            appearance: auto !important;
          }
          input[type="date"]::-webkit-calendar-picker-indicator,
          input[type="time"]::-webkit-calendar-picker-indicator {
            filter: invert(1);
            cursor: pointer;
            opacity: 1;
            display: block;
            width: 20px;
            height: 20px;
          }
          input[type="date"]::-webkit-inner-spin-button,
          input[type="time"]::-webkit-inner-spin-button {
            display: none;
          }
        `}</style>
      </PageContainer>
    </AppLayout>
  );
}
