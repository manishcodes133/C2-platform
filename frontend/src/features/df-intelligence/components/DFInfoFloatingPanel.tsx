import React, { useState, useCallback, useMemo, useEffect } from "react";
import {
  Pin,
  PinOff,
  MapPin,
  Activity,
  Radio,
  Target,
  Navigation,
  ChevronLeft,
  X,
  Shield,
  Info,
  CheckCircle2,
  AlertTriangle,
} from "lucide-react";
import type { DFTargetSummaryResponse } from "../services/dfIntelligenceApi";
import type { Station } from "../utils/triangulation";
import { useDFContextSafe, type SensorAssetInfo } from "../context/DFContext";

const MAP_DF_INFO_PINNED_KEY = "ui.operator.map.dfInfoPinned";

export interface DFInfoFloatingPanelProps {
  stations: Station[];
  targetSummary?: DFTargetSummaryResponse | null;
  selectedEventId?: string | null;
  highlightedSensorId?: string | null;
  onSelectSensor?: (sensorId: string | null) => void;
  onFlyTo?: (lat: number, lon: number, zoom?: number) => void;
}

export const DFInfoFloatingPanel: React.FC<DFInfoFloatingPanelProps> = ({
  stations,
  targetSummary,
  selectedEventId,
  highlightedSensorId,
  onSelectSensor,
  onFlyTo,
}) => {
  const { sensors, latestBySystem, allLatestBySystem } = useDFContextSafe();

  const [isPinned, setIsPinned] = useState<boolean>(() => {
    try {
      return localStorage.getItem(MAP_DF_INFO_PINNED_KEY) === "true";
    } catch {
      return false;
    }
  });
  const [isHovered, setIsHovered] = useState<boolean>(false);
  const [isExpanded, setIsExpanded] = useState<boolean>(false);

  // Auto-expand whenever a sensor is selected or clicked (Phase 3 & 5)
  useEffect(() => {
    if (highlightedSensorId) {
      setIsExpanded(true);
    }
  }, [highlightedSensorId]);

  const handleTogglePin = useCallback(() => {
    setIsPinned((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(MAP_DF_INFO_PINNED_KEY, String(next));
      } catch {}
      if (next) {
        setIsExpanded(true);
      }
      return next;
    });
  }, []);

  const shouldShowCollapsed = !isPinned && !isHovered && !isExpanded && !highlightedSensorId;
  const intersections = targetSummary?.pairwise_intersections || [];
  const validIntersections = intersections.filter((p) => p.latitude != null && p.longitude != null);

  const loc = targetSummary?.localization;
  const trk = targetSummary?.track;

  // ── Authoritative Selected Sensor Resolution (Phase 4, 8, 9) ───────────────
  const selectedSensor = useMemo(() => {
    if (!highlightedSensorId) return null;

    // 1. Authoritative measurement from targetSummary for current event
    const eventBearing = targetSummary?.bearings?.find(
      (b) => b.system_id === highlightedSensorId || b.sensor_id === highlightedSensorId
    );

    // 2. Station telemetry from active stations list
    const station = stations.find((s) => s.system_id === highlightedSensorId);

    // 3. Sensor asset/configuration from backend sensors list
    const sensorConfig = sensors.find(
      (s: SensorAssetInfo) => s.id === highlightedSensorId || s.name === highlightedSensorId
    );

    // 4. Live RF telemetry packet from WebSocket buffer
    const rfPacket = latestBySystem[highlightedSensorId] || allLatestBySystem[highlightedSensorId];

    const systemId = eventBearing?.system_id || station?.system_id || sensorConfig?.name || highlightedSensorId;
    const name = sensorConfig?.name || station?.system_id || highlightedSensorId;
    const lat = eventBearing?.latitude ?? station?.lat ?? sensorConfig?.latitude;
    const lon = eventBearing?.longitude ?? station?.lon ?? sensorConfig?.longitude;
    const alt = sensorConfig?.altitude ?? eventBearing?.altitude;

    // DOA resolution (Phase 8 & 9)
    const rawDoa =
      eventBearing?.raw_doa ??
      station?.raw_bearing ??
      rfPacket?.raw_doa ??
      station?.bearing ??
      rfPacket?.doa;

    const calDoa =
      eventBearing?.calibrated_doa ??
      (eventBearing?.calibration_applied ? eventBearing.bearing_deg : null) ??
      station?.calibrated_bearing ??
      rfPacket?.calibrated_doa;

    const isCalibrated = Boolean(
      eventBearing?.calibration_applied ||
        station?.calibration_applied ||
        rfPacket?.calibration_applied ||
        calDoa != null
    );

    const doaStd = eventBearing?.doa_std_deg ?? rfPacket?.doa_std;

    // Quality resolution
    const quality =
      eventBearing?.quality ??
      station?.measurement_quality ??
      rfPacket?.measurement_quality ??
      rfPacket?.quality?.level ??
      null;

    const qualityScore =
      eventBearing?.quality_score ??
      station?.quality_score ??
      rfPacket?.quality_score ??
      rfPacket?.quality?.score;

    const qualityReasons = station?.quality_reasons ?? rfPacket?.quality_reasons ?? rfPacket?.quality?.reasons;

    // Decision / Contribution in Event (Phase 28)
    const decision = eventBearing
      ? (eventBearing.decision ?? (eventBearing.status === "EXCLUDED" ? "EXCLUDED" : "USED"))
      : null;
    const isUsedInAoa = decision === "USED";

    // Signal telemetry
    const freq = rfPacket?.freq ?? (eventBearing?.frequency_hz ? eventBearing.frequency_hz / 1e6 : undefined);
    const bw = rfPacket?.bw ?? (eventBearing?.bandwidth_hz ? eventBearing.bandwidth_hz / 1e3 : undefined);
    const power = rfPacket?.power ?? eventBearing?.power_dbm ?? station?.power;
    const snr = rfPacket?.snr ?? eventBearing?.snr_db ?? station?.snr;
    const timestamp = eventBearing?.timestamp ?? rfPacket?.timestamp;

    // Calibration details
    const calStatus =
      eventBearing?.calibration_status ??
      station?.calibration_status ??
      rfPacket?.calibration_status ??
      (isCalibrated ? "CALIBRATED" : "NOT_CALIBRATED");

    const calVersion =
      eventBearing?.calibration_version ??
      station?.calibration_version ??
      rfPacket?.calibration_version ??
      (isCalibrated ? "CAL-V1" : null);

    // Associated intersections for this specific sensor (Phase 27)
    const sensorIntersections = validIntersections.filter(
      (intItem) => intItem.sensor_a === systemId || intItem.sensor_b === systemId
    );

    const hasEventMeasurement = Boolean(eventBearing || station);

    return {
      systemId,
      name,
      sensorType: "DIRECTION_FINDER",
      status: sensorConfig?.status || station?.status || (hasEventMeasurement ? "ACTIVE" : "STANDBY"),
      lat,
      lon,
      alt,
      rawDoa,
      calDoa,
      isCalibrated,
      doaStd,
      quality,
      qualityScore,
      qualityReasons,
      decision,
      isUsedInAoa,
      freq,
      bw,
      power,
      snr,
      timestamp,
      calStatus,
      calVersion,
      sensorIntersections,
      hasEventMeasurement,
    };
  }, [
    highlightedSensorId,
    targetSummary,
    stations,
    sensors,
    latestBySystem,
    allLatestBySystem,
    validIntersections,
  ]);

  return (
    <div
      className="df-floating-panel"
      style={{
        position: "absolute",
        right: 14,
        bottom: 24,
        zIndex: 1000,
        pointerEvents: "auto",
      }}
    >
      {shouldShowCollapsed ? (
        /* ── COLLAPSED PILL ── */
        <div
          onClick={() => setIsExpanded(true)}
          onMouseEnter={() => setIsHovered(true)}
          title="Click or hover to expand DF Information"
          style={{
            display: "flex",
            alignItems: "center",
            gap: "8px",
            background: "rgba(11, 26, 46, 0.94)",
            backdropFilter: "blur(10px)",
            WebkitBackdropFilter: "blur(10px)",
            border: "1px solid rgba(0, 229, 255, 0.35)",
            borderRadius: "20px",
            padding: "6px 14px",
            boxShadow: "0 8px 24px rgba(0, 0, 0, 0.5), 0 0 12px rgba(0, 229, 255, 0.2)",
            cursor: "pointer",
            color: "#d7f3ff",
            fontSize: "11px",
            fontWeight: 700,
            letterSpacing: "0.5px",
            textTransform: "uppercase",
            transition: "all 0.2s ease",
            userSelect: "none",
          }}
        >
          <span
            style={{
              width: "8px",
              height: "8px",
              borderRadius: "50%",
              background: "#00ff9c",
              boxShadow: "0 0 8px #00ff9c",
            }}
          />
          <span>DF INFO ({stations.length})</span>
          <button
            type="button"
            title="Pin DF Information open"
            onClick={(e) => {
              e.stopPropagation();
              handleTogglePin();
            }}
            style={{
              background: "rgba(0, 229, 255, 0.15)",
              border: "1px solid rgba(0, 229, 255, 0.35)",
              borderRadius: "6px",
              color: "#00e5ff",
              cursor: "pointer",
              padding: "3px 6px",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              marginLeft: "4px",
              transition: "all 0.15s ease",
            }}
          >
            <Pin size={12} />
          </button>
        </div>
      ) : (
        /* ── EXPANDED FLOATING CARD ── */
        <div
          className="df-floating-panel"
          onMouseEnter={() => setIsHovered(true)}
          onMouseLeave={() => {
            setIsHovered(false);
            if (!isPinned && !highlightedSensorId && !isExpanded) {
              setIsExpanded(false);
            }
          }}
          style={{
            width: "clamp(310px, 26vw, 360px)",
            maxHeight: "clamp(360px, 58vh, 520px)",
            background: "rgba(11, 26, 46, 0.95)",
            backdropFilter: "blur(14px)",
            WebkitBackdropFilter: "blur(14px)",
            border: "1px solid rgba(0, 229, 255, 0.38)",
            borderRadius: "10px",
            boxShadow: "0 10px 36px rgba(0, 0, 0, 0.65), 0 0 24px rgba(0, 229, 255, 0.18)",
            padding: "12px 14px",
            color: "#d7f3ff",
            fontFamily: "system-ui, -apple-system, sans-serif",
            fontSize: "12px",
            display: "flex",
            flexDirection: "column",
            gap: "10px",
            overflow: "hidden",
            transition: "all 0.2s cubic-bezier(0.4, 0, 0.2, 1)",
          }}
        >
          {/* Header */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              borderBottom: "1px solid rgba(0, 229, 255, 0.18)",
              paddingBottom: "8px",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              {selectedSensor && (
                <button
                  type="button"
                  onClick={() => onSelectSensor?.(null)}
                  title="Return to all DF sensors list"
                  style={{
                    background: "rgba(0, 229, 255, 0.12)",
                    border: "1px solid rgba(0, 229, 255, 0.3)",
                    borderRadius: "4px",
                    color: "#00e5ff",
                    cursor: "pointer",
                    padding: "2px 6px",
                    display: "flex",
                    alignItems: "center",
                    gap: "2px",
                    fontSize: "10px",
                    fontWeight: 700,
                  }}
                >
                  <ChevronLeft size={12} />
                  <span>ALL</span>
                </button>
              )}
              <span
                style={{
                  fontSize: "11px",
                  fontWeight: 800,
                  letterSpacing: "0.8px",
                  textTransform: "uppercase",
                  color: "#00e5ff",
                  display: "flex",
                  alignItems: "center",
                  gap: "6px",
                }}
              >
                <span
                  style={{
                    width: "6px",
                    height: "6px",
                    borderRadius: "50%",
                    background: "#00ff9c",
                    boxShadow: "0 0 6px #00ff9c",
                  }}
                />
                {selectedSensor ? selectedSensor.systemId : "DF INFORMATION"}
              </span>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: "6px" }}>
              {selectedSensor ? (
                <span
                  style={{
                    fontSize: "10px",
                    color: selectedSensor.status === "ACTIVE" ? "#4ade80" : "#fbbf24",
                    fontWeight: 700,
                    background:
                      selectedSensor.status === "ACTIVE"
                        ? "rgba(74, 222, 128, 0.15)"
                        : "rgba(251, 191, 36, 0.15)",
                    padding: "1px 6px",
                    borderRadius: "10px",
                    border: "1px solid rgba(0, 229, 255, 0.2)",
                  }}
                >
                  {selectedSensor.status}
                </span>
              ) : (
                <span
                  style={{
                    fontSize: "10px",
                    color: "#7fb3d5",
                    fontWeight: 600,
                    background: "rgba(0, 229, 255, 0.1)",
                    padding: "1px 6px",
                    borderRadius: "10px",
                    border: "1px solid rgba(0, 229, 255, 0.2)",
                  }}
                >
                  {stations.length} ACTIVE
                </span>
              )}

              <button
                type="button"
                onClick={handleTogglePin}
                aria-label={isPinned ? "Unpin DF Information" : "Pin DF Information"}
                title={
                  isPinned
                    ? "Unpin DF Information — auto-collapse on mouse leave"
                    : "Pin DF Information open"
                }
                style={{
                  width: 22,
                  height: 22,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  borderRadius: 5,
                  border: isPinned
                    ? "1px solid rgba(0, 229, 255, 0.5)"
                    : "1px solid rgba(255, 255, 255, 0.15)",
                  background: isPinned
                    ? "rgba(0, 229, 255, 0.2)"
                    : "rgba(255, 255, 255, 0.05)",
                  color: isPinned ? "#00e5ff" : "#94a3b8",
                  cursor: "pointer",
                  transition: "all 0.18s ease",
                  padding: 0,
                }}
              >
                {isPinned ? <PinOff size={12} /> : <Pin size={12} />}
              </button>

              {selectedSensor && (
                <button
                  type="button"
                  onClick={() => onSelectSensor?.(null)}
                  title="Deselect sensor"
                  style={{
                    width: 22,
                    height: 22,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    borderRadius: 5,
                    border: "1px solid rgba(255, 255, 255, 0.15)",
                    background: "rgba(255, 255, 255, 0.05)",
                    color: "#94a3b8",
                    cursor: "pointer",
                    padding: 0,
                  }}
                >
                  <X size={12} />
                </button>
              )}
            </div>
          </div>

          {/* Context Event Ribbon */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              background: "rgba(5, 13, 22, 0.5)",
              border: "1px solid rgba(0, 229, 255, 0.12)",
              borderRadius: "6px",
              padding: "4px 8px",
              fontSize: "10px",
              color: "#94a3b8",
            }}
          >
            <div>
              <span style={{ color: "#7fb3d5" }}>EVENT: </span>
              <span style={{ color: "#38bdf8", fontWeight: 700, fontFamily: "monospace" }}>
                {selectedEventId || targetSummary?.event_id || "ALL / LIVE"}
              </span>
            </div>
            <div style={{ display: "flex", gap: "6px" }}>
              <span
                style={{
                  color: loc?.status === "VALID" ? "#4ade80" : "#fbbf24",
                  fontWeight: 700,
                }}
              >
                AOA: {loc?.status || "READY"}
              </span>
              <span style={{ color: "#94a3b8" }}>•</span>
              <span
                style={{
                  color:
                    trk?.status === "ACTIVE" || trk?.status === "CONFIRMED"
                      ? "#38bdf8"
                      : "#94a3b8",
                  fontWeight: 700,
                }}
              >
                TRACK: {trk?.status || "NONE"}
              </span>
            </div>
          </div>

          {/* Scrollable Container */}
          <div
            style={{
              overflowY: "auto",
              display: "flex",
              flexDirection: "column",
              gap: "12px",
              paddingRight: "2px",
            }}
          >
            {/* ══════════════════════════════════════════════════════════════════
                VIEW A: DETAILED SELECTED DF SENSOR CARD (Phase 3, 8, 9, 26)
            ══════════════════════════════════════════════════════════════════ */}
            {selectedSensor ? (
              <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                {/* Geolocation Section */}
                <div
                  style={{
                    background: "rgba(5, 13, 22, 0.6)",
                    border: "1px solid rgba(0, 229, 255, 0.25)",
                    borderRadius: "6px",
                    padding: "8px 10px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      marginBottom: "6px",
                      borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
                      paddingBottom: "4px",
                    }}
                  >
                    <span style={{ fontSize: "10px", fontWeight: 700, color: "#a5f3fc", textTransform: "uppercase" }}>
                      Geolocation
                    </span>
                    {selectedSensor.lat != null && selectedSensor.lon != null && (
                      <button
                        type="button"
                        title="Fly to sensor location on map"
                        onClick={() => onFlyTo?.(selectedSensor.lat!, selectedSensor.lon!, 15)}
                        style={{
                          background: "rgba(0, 229, 255, 0.12)",
                          border: "1px solid rgba(0, 229, 255, 0.3)",
                          borderRadius: "4px",
                          color: "#38bdf8",
                          cursor: "pointer",
                          padding: "2px 6px",
                          display: "flex",
                          alignItems: "center",
                          gap: "3px",
                          fontSize: "10px",
                          fontWeight: 600,
                        }}
                      >
                        <MapPin size={11} /> Locate
                      </button>
                    )}
                  </div>
                  <div
                    style={{
                      fontFamily: "monospace, sans-serif",
                      fontSize: "11px",
                      color: "#7fb3d5",
                      lineHeight: "1.5",
                      display: "grid",
                      gridTemplateColumns: "auto 1fr auto 1fr",
                      columnGap: "8px",
                      rowGap: "2px",
                    }}
                  >
                    <span>Lat:</span>
                    <span style={{ color: "#d7f3ff", fontWeight: 600 }}>
                      {selectedSensor.lat != null ? `${selectedSensor.lat.toFixed(6)}°` : "N/A"}
                    </span>
                    <span>Lon:</span>
                    <span style={{ color: "#d7f3ff", fontWeight: 600 }}>
                      {selectedSensor.lon != null ? `${selectedSensor.lon.toFixed(6)}°` : "N/A"}
                    </span>
                    <span>Alt:</span>
                    <span style={{ color: "#d7f3ff" }}>
                      {selectedSensor.alt != null ? `${selectedSensor.alt.toFixed(1)} m` : "Surface"}
                    </span>
                    <span>Type:</span>
                    <span style={{ color: "#d7f3ff" }}>{selectedSensor.sensorType}</span>
                  </div>
                </div>

                {/* DF Measurement Section (Phase 8 & 9) */}
                <div
                  style={{
                    background: "rgba(5, 13, 22, 0.6)",
                    border: "1px solid rgba(0, 229, 255, 0.25)",
                    borderRadius: "6px",
                    padding: "8px 10px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      marginBottom: "6px",
                      borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
                      paddingBottom: "4px",
                    }}
                  >
                    <span style={{ fontSize: "10px", fontWeight: 700, color: "#facc15", textTransform: "uppercase" }}>
                      DF Measurement
                    </span>
                    <span
                      style={{
                        fontSize: "9.5px",
                        padding: "1px 5px",
                        borderRadius: "3px",
                        fontWeight: 700,
                        background:
                          selectedSensor.decision === "USED"
                            ? "rgba(74, 222, 128, 0.2)"
                            : selectedSensor.decision == null
                            ? "rgba(148, 163, 184, 0.2)"
                            : "rgba(239, 68, 68, 0.2)",
                        color: selectedSensor.decision === "USED" ? "#4ade80" : selectedSensor.decision == null ? "#94a3b8" : "#f87171",
                        border: `1px solid ${selectedSensor.decision === "USED" ? "#4ade80" : selectedSensor.decision == null ? "#475569" : "#ef4444"}`,
                      }}
                    >
                      {selectedSensor.decision === "USED" ? "USED IN AOA" : selectedSensor.decision == null ? "NO EVENT DATA" : "EXCLUDED"}
                    </span>
                  </div>

                  {!selectedSensor.hasEventMeasurement ? (
                    <div
                      style={{
                        padding: "6px",
                        background: "rgba(245, 158, 11, 0.1)",
                        border: "1px dashed #f59e0b",
                        borderRadius: "4px",
                        color: "#fbbf24",
                        fontSize: "10.5px",
                        textAlign: "center",
                      }}
                    >
                      SENSOR DATA UNAVAILABLE FOR SELECTED EVENT
                    </div>
                  ) : (
                    <div
                      style={{
                        display: "grid",
                        gridTemplateColumns: "1fr 1fr",
                        gap: "6px",
                        fontFamily: "monospace, sans-serif",
                      }}
                    >
                      <div style={{ background: "rgba(11, 26, 46, 0.8)", padding: "5px 7px", borderRadius: "4px" }}>
                        <div style={{ fontSize: "9.5px", color: "#94a3b8" }}>RAW DOA</div>
                        <div style={{ fontSize: "13px", fontWeight: 800, color: "#f8fafc" }}>
                          {selectedSensor.rawDoa != null ? `${selectedSensor.rawDoa.toFixed(1)}°` : "N/A"}
                        </div>
                      </div>

                      <div style={{ background: "rgba(11, 26, 46, 0.8)", padding: "5px 7px", borderRadius: "4px" }}>
                        <div style={{ fontSize: "9.5px", color: "#94a3b8" }}>CALIBRATED DOA</div>
                        <div
                          style={{
                            fontSize: "13px",
                            fontWeight: 800,
                            color: selectedSensor.isCalibrated ? "#38bdf8" : "#94a3b8",
                          }}
                        >
                          {selectedSensor.calDoa != null
                            ? `${selectedSensor.calDoa.toFixed(1)}°`
                            : selectedSensor.isCalibrated
                            ? `${selectedSensor.rawDoa?.toFixed(1)}°`
                            : "NOT AVAILABLE"}
                        </div>
                      </div>

                      <div style={{ background: "rgba(11, 26, 46, 0.8)", padding: "5px 7px", borderRadius: "4px" }}>
                        <div style={{ fontSize: "9.5px", color: "#94a3b8" }}>DOA STD</div>
                        <div style={{ fontSize: "12px", fontWeight: 700, color: "#f8fafc" }}>
                          {selectedSensor.doaStd != null ? `±${selectedSensor.doaStd.toFixed(1)}°` : "N/A"}
                        </div>
                      </div>

                      <div style={{ background: "rgba(11, 26, 46, 0.8)", padding: "5px 7px", borderRadius: "4px" }}>
                        <div style={{ fontSize: "9.5px", color: "#94a3b8" }}>QUALITY</div>
                        <div
                          style={{
                            fontSize: "12px",
                            fontWeight: 700,
                            color:
                              selectedSensor.quality === "HIGH" || selectedSensor.quality === "GOOD"
                                ? "#4ade80"
                                : selectedSensor.quality === "MEDIUM"
                                ? "#38bdf8"
                                : selectedSensor.quality == null
                                ? "#94a3b8"
                                : "#fbbf24",
                          }}
                        >
                          {selectedSensor.quality ?? "N/A"}{" "}
                          {selectedSensor.qualityScore != null ? `(${selectedSensor.qualityScore}/100)` : ""}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Signal Telemetry & Calibration Section */}
                <div
                  style={{
                    background: "rgba(5, 13, 22, 0.6)",
                    border: "1px solid rgba(0, 229, 255, 0.25)",
                    borderRadius: "6px",
                    padding: "8px 10px",
                  }}
                >
                  <div
                    style={{
                      fontSize: "10px",
                      fontWeight: 700,
                      color: "#38bdf8",
                      textTransform: "uppercase",
                      marginBottom: "6px",
                      borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
                      paddingBottom: "4px",
                    }}
                  >
                    Signal & Calibration
                  </div>
                  <div
                    style={{
                      fontFamily: "monospace, sans-serif",
                      fontSize: "11px",
                      color: "#7fb3d5",
                      lineHeight: "1.5",
                      display: "grid",
                      gridTemplateColumns: "auto 1fr auto 1fr",
                      columnGap: "8px",
                      rowGap: "2px",
                    }}
                  >
                    <span>Freq:</span>
                    <span style={{ color: "#d7f3ff" }}>
                      {selectedSensor.freq != null ? `${selectedSensor.freq.toFixed(3)} MHz` : "—"}
                    </span>
                    <span>Power:</span>
                    <span style={{ color: "#d7f3ff" }}>
                      {selectedSensor.power != null ? `${selectedSensor.power.toFixed(1)} dBm` : "—"}
                    </span>
                    <span>SNR:</span>
                    <span style={{ color: "#d7f3ff" }}>
                      {selectedSensor.snr != null ? `${selectedSensor.snr.toFixed(1)} dB` : "—"}
                    </span>
                    <span>BW:</span>
                    <span style={{ color: "#d7f3ff" }}>
                      {selectedSensor.bw != null ? `${selectedSensor.bw.toFixed(1)} kHz` : "—"}
                    </span>
                    <span>Cal:</span>
                    <span style={{ color: selectedSensor.isCalibrated ? "#4ade80" : "#fbbf24" }}>
                      {selectedSensor.calStatus}
                    </span>
                    <span>Ver:</span>
                    <span style={{ color: "#d7f3ff" }}>{selectedSensor.calVersion || "—"}</span>
                  </div>
                  {selectedSensor.timestamp && (
                    <div
                      style={{
                        marginTop: "5px",
                        fontSize: "9.5px",
                        color: "#94a3b8",
                        borderTop: "1px dashed rgba(255, 255, 255, 0.08)",
                        paddingTop: "3px",
                      }}
                    >
                      Time: {selectedSensor.timestamp}
                    </div>
                  )}
                </div>

                {/* Intersections Involving This Sensor (Phase 27) */}
                <div
                  style={{
                    background: "rgba(5, 13, 22, 0.6)",
                    border: "1px solid rgba(0, 229, 255, 0.25)",
                    borderRadius: "6px",
                    padding: "8px 10px",
                  }}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      fontSize: "10px",
                      fontWeight: 700,
                      color: "#f59e0b",
                      textTransform: "uppercase",
                      marginBottom: "6px",
                      borderBottom: "1px solid rgba(255, 255, 255, 0.08)",
                      paddingBottom: "4px",
                    }}
                  >
                    <span>Related Intersections</span>
                    <span style={{ color: "#fde68a" }}>{selectedSensor.sensorIntersections.length}</span>
                  </div>

                  {selectedSensor.sensorIntersections.length === 0 ? (
                    <div style={{ color: "#7fb3d5", fontStyle: "italic", fontSize: "10.5px" }}>
                      No pairwise intersections for this sensor in current event
                    </div>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", gap: "5px" }}>
                      {selectedSensor.sensorIntersections.map((intItem, idx) => (
                        <div
                          key={intItem.pair_id || `sel-int-${idx}`}
                          onClick={() => {
                            if (intItem.latitude != null && intItem.longitude != null) {
                              onFlyTo?.(intItem.latitude, intItem.longitude, 14);
                            }
                          }}
                          style={{
                            background: "rgba(11, 26, 46, 0.8)",
                            border: "1px solid rgba(245, 158, 11, 0.3)",
                            borderRadius: "4px",
                            padding: "4px 6px",
                            cursor: "pointer",
                            fontSize: "10.5px",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                          }}
                        >
                          <div>
                            <span style={{ color: "#facc15", fontWeight: 700 }}>
                              {intItem.sensor_a === selectedSensor.systemId
                                ? intItem.sensor_b
                                : intItem.sensor_a}
                            </span>
                            <span style={{ color: "#7fb3d5", marginLeft: "6px", fontFamily: "monospace" }}>
                              {intItem.latitude?.toFixed(5)}°, {intItem.longitude?.toFixed(5)}°
                            </span>
                          </div>
                          <button
                            type="button"
                            title="Locate intersection on map"
                            style={{
                              background: "transparent",
                              border: "none",
                              color: "#f59e0b",
                              cursor: "pointer",
                              padding: "1px",
                            }}
                          >
                            <MapPin size={11} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ) : (
              /* ══════════════════════════════════════════════════════════════════
                  VIEW B: OVERVIEW SENSORS & INTERSECTIONS LIST (Phase 13)
              ══════════════════════════════════════════════════════════════════ */
              <div style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
                {/* Prompt Banner */}
                <div
                  style={{
                    background: "rgba(0, 229, 255, 0.08)",
                    border: "1px dashed rgba(0, 229, 255, 0.3)",
                    borderRadius: "6px",
                    padding: "6px 8px",
                    fontSize: "10.5px",
                    color: "#7fb3d5",
                    textAlign: "center",
                    fontWeight: 600,
                  }}
                >
                  SELECT A DF SENSOR ON MAP OR LIST BELOW TO VIEW DETAILED TELEMETRY
                </div>

                {/* Active Direction Finders */}
                <div>
                  <div
                    style={{
                      fontSize: "10.5px",
                      fontWeight: 700,
                      textTransform: "uppercase",
                      color: "#a5f3fc",
                      marginBottom: "6px",
                      letterSpacing: "0.5px",
                      display: "flex",
                      justifyContent: "space-between",
                    }}
                  >
                    <span>Active Direction Finders</span>
                    <span style={{ color: "#00e5ff" }}>{stations.length}</span>
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    {stations.map((st, idx) => {
                      const name = st.system_id || `DF-${idx + 1}`;
                      const lat = typeof st.lat === "number" ? st.lat.toFixed(5) : "N/A";
                      const lon = typeof st.lon === "number" ? st.lon.toFixed(5) : "N/A";
                      const doaDeg = st.calibrated_bearing != null ? st.calibrated_bearing : st.bearing;

                      return (
                        <div
                          key={st.system_id || `df-station-${idx}`}
                          onClick={() => {
                            onSelectSensor?.(st.system_id);
                            if (typeof st.lat === "number" && typeof st.lon === "number") {
                              onFlyTo?.(st.lat, st.lon, 14);
                            }
                          }}
                          style={{
                            background: "rgba(5, 13, 22, 0.6)",
                            border: "1px solid rgba(255, 255, 255, 0.08)",
                            borderRadius: "6px",
                            padding: "6px 8px",
                            cursor: "pointer",
                            transition: "all 0.15s ease",
                          }}
                        >
                          <div
                            style={{
                              fontWeight: 700,
                              color: "#ffffff",
                              fontSize: "11.5px",
                              marginBottom: "3px",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                            }}
                          >
                            <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
                              <span style={{ color: "#00e5ff" }}>●</span> {name}
                            </span>
                            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                              {doaDeg != null && !isNaN(doaDeg) && (
                                <span
                                  style={{
                                    color: "#facc15",
                                    fontFamily: "monospace",
                                    fontSize: "10.5px",
                                    fontWeight: 800,
                                  }}
                                >
                                  {doaDeg.toFixed(1)}°
                                </span>
                              )}
                              <button
                                type="button"
                                title="Locate / Focus DF on map"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSelectSensor?.(st.system_id);
                                  if (typeof st.lat === "number" && typeof st.lon === "number") {
                                    onFlyTo?.(st.lat, st.lon, 14);
                                  }
                                }}
                                style={{
                                  background: "transparent",
                                  border: "none",
                                  color: "#38bdf8",
                                  cursor: "pointer",
                                  padding: "2px",
                                }}
                              >
                                <MapPin size={12} />
                              </button>
                            </div>
                          </div>
                          <div
                            style={{
                              fontFamily: "monospace, sans-serif",
                              fontSize: "11px",
                              color: "#7fb3d5",
                              lineHeight: "1.4",
                              display: "grid",
                              gridTemplateColumns: "auto 1fr auto 1fr",
                              columnGap: "6px",
                            }}
                          >
                            <span>Lat:</span>
                            <span style={{ color: "#d7f3ff" }}>{lat}</span>
                            <span>Lon:</span>
                            <span style={{ color: "#d7f3ff" }}>{lon}</span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* SECTION 2 — Intersections */}
                <div>
                  <div
                    style={{
                      fontSize: "10.5px",
                      fontWeight: 700,
                      textTransform: "uppercase",
                      color: "#f59e0b",
                      marginBottom: "6px",
                      letterSpacing: "0.5px",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <span>Intersections</span>
                    {validIntersections.length > 0 && (
                      <span
                        style={{
                          fontSize: "9px",
                          color: "#fde68a",
                          background: "rgba(245, 158, 11, 0.2)",
                          padding: "1px 5px",
                          borderRadius: "8px",
                        }}
                      >
                        {validIntersections.length}
                      </span>
                    )}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: "6px" }}>
                    {validIntersections.length === 0 ? (
                      <div
                        style={{
                          background: "rgba(5, 13, 22, 0.4)",
                          border: "1px dashed rgba(255, 255, 255, 0.1)",
                          borderRadius: "6px",
                          padding: "8px",
                          textAlign: "center",
                          color: "#7fb3d5",
                          fontStyle: "italic",
                          fontSize: "11px",
                        }}
                      >
                        {stations.length < 2
                          ? "Minimum 2 DF sensors required"
                          : "No active intersections"}
                      </div>
                    ) : (
                      validIntersections.map((intItem, idx) => (
                        <div
                          key={intItem.pair_id || `panel-int-${idx}`}
                          onClick={() => {
                            if (intItem.latitude != null && intItem.longitude != null) {
                              onFlyTo?.(intItem.latitude, intItem.longitude, 14);
                            }
                          }}
                          style={{
                            background: "rgba(5, 13, 22, 0.6)",
                            border: "1px solid rgba(245, 158, 11, 0.25)",
                            borderRadius: "6px",
                            padding: "6px 8px",
                            cursor: "pointer",
                            transition: "all 0.15s ease",
                          }}
                        >
                          <div
                            style={{
                              fontWeight: 700,
                              color: "#fde68a",
                              fontSize: "11px",
                              marginBottom: "4px",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                              <span>Intersection</span>
                              <span style={{ color: "#94a3b8" }}>•</span>
                              <span style={{ color: "#ffffff", fontWeight: 800 }}>
                                {intItem.sensor_a} ↔ {intItem.sensor_b}
                              </span>
                            </div>
                            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                              <span
                                style={{
                                  fontSize: "9px",
                                  padding: "1px 4px",
                                  borderRadius: 3,
                                  background:
                                    intItem.quality === "GOOD"
                                      ? "rgba(74, 222, 128, 0.2)"
                                      : "rgba(251, 191, 36, 0.2)",
                                  color: intItem.quality === "GOOD" ? "#4ade80" : "#fbbf24",
                                }}
                              >
                                {intItem.quality || "GOOD"}
                              </span>
                              <button
                                type="button"
                                title="Locate intersection on map"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (intItem.latitude != null && intItem.longitude != null) {
                                    onFlyTo?.(intItem.latitude, intItem.longitude, 14);
                                  }
                                }}
                                style={{
                                  background: "transparent",
                                  border: "none",
                                  color: "#f59e0b",
                                  cursor: "pointer",
                                  padding: "2px",
                                }}
                              >
                                <MapPin size={12} />
                              </button>
                            </div>
                          </div>
                          <div
                            style={{
                              fontFamily: "monospace, sans-serif",
                              fontSize: "11px",
                              color: "#7fb3d5",
                              lineHeight: "1.4",
                              display: "grid",
                              gridTemplateColumns: "auto 1fr",
                              columnGap: "8px",
                            }}
                          >
                            <span>Latitude:</span>
                            <span style={{ color: "#d7f3ff" }}>
                              {intItem.latitude != null ? intItem.latitude.toFixed(6) : "N/A"}
                            </span>
                            <span>Longitude:</span>
                            <span style={{ color: "#d7f3ff" }}>
                              {intItem.longitude != null ? intItem.longitude.toFixed(6) : "N/A"}
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default DFInfoFloatingPanel;
