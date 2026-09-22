import React, { useState, useMemo } from "react";
import { X, Check, AlertCircle, Compass, Sliders, Shield, FileText, ArrowRight } from "lucide-react";
import { useTheme } from "../../../context/ThemeContext";
import type {
  DFSensorRecord,
  DFDoaCalibrationRecord,
  DFDoaCalibrationCreate,
  DFOrientationReference,
} from "../services/dfIntelligenceApi";
import { createSensorCalibration } from "../services/dfIntelligenceApi";

interface Props {
  sensor: DFSensorRecord;
  activeCalibration?: DFDoaCalibrationRecord | null;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (newCalib: DFDoaCalibrationRecord) => void;
}

// Reusable angle normalization matching backend
function normalizeAngle(angle: number): number {
  if (isNaN(angle)) return 0;
  let val = angle % 360;
  if (val < 0) val += 360;
  if (val >= 360 || Math.abs(val - 360) < 1e-6) val = 0;
  return Number(val.toFixed(2));
}

export default function DFSensorCalibrationModal({
  sensor,
  activeCalibration,
  isOpen,
  onClose,
  onSuccess,
}: Props) {
  const { theme } = useTheme();

  // Suggest next version increment
  const suggestedVersion = useMemo(() => {
    const sid = (sensor.system_id || "DF").replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
    if (!activeCalibration || !activeCalibration.calibration_version) {
      return `CAL-${sid}-001`;
    }
    const current = activeCalibration.calibration_version;
    const match = current.match(/(.*?)-(\d+)$/);
    if (match) {
      const nextNum = String(parseInt(match[2], 10) + 1).padStart(match[2].length, "0");
      return `${match[1]}-${nextNum}`;
    }
    return `${current}-v2`;
  }, [sensor, activeCalibration]);

  const [version, setVersion] = useState(suggestedVersion);
  const [offset, setOffset] = useState<number>(activeCalibration?.correction_offset ?? 0.0);
  const [referenceDoa, setReferenceDoa] = useState<number>(activeCalibration?.reference_doa ?? 0.0);
  const [orientationRef, setOrientationRef] = useState<DFOrientationReference>(
    activeCalibration?.orientation_reference || sensor.orientation_reference || "TRUE_NORTH"
  );
  const [notes, setNotes] = useState("");
  const [approvedBy, setApprovedBy] = useState("");
  const [previewRaw, setPreviewRaw] = useState<number>(100.0);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!isOpen) return null;

  const colors = theme?.colors || {
    background: "#060d1a",
    surface: "#0b1a2e",
    border: "#0e2a45",
    primary: "#00e5ff",
    textPrimary: "#e8f3ff",
    textSecondary: "#b8c7d9",
    textMuted: "#7f93aa",
  };

  const previewCalibrated = normalizeAngle(previewRaw + Number(offset || 0));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const cleanVer = version.trim();
    if (!cleanVer) {
      setError("Calibration version is required.");
      return;
    }

    const numOffset = Number(offset);
    if (isNaN(numOffset) || numOffset < -180 || numOffset > 180) {
      setError("Correction offset must be between -180.0° and +180.0°.");
      return;
    }

    const numRef = Number(referenceDoa);
    if (isNaN(numRef) || numRef < 0 || numRef >= 360) {
      setError("Reference DOA must be between 0.0° and 359.9°.");
      return;
    }

    setLoading(true);
    try {
      const payload: DFDoaCalibrationCreate = {
        calibration_version: cleanVer,
        calibration_method: "OFFSET",
        correction_offset: numOffset,
        reference_doa: numRef,
        orientation_reference: orientationRef,
        status: "ACTIVE",
        notes: notes.trim() || undefined,
        approved_by: approvedBy.trim() || undefined,
      };

      const result = await createSensorCalibration(sensor.id, payload);
      onSuccess(result);
      onClose();
    } catch (err: any) {
      const msg = err.response?.data?.detail || err.message || "Failed to create calibration.";
      setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const presetOffsets = [-5, -3, -1, 0, 1, 3, 5];

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "rgba(0, 0, 0, 0.75)",
        backdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: "100%",
          maxWidth: 580,
          background: colors.surface || "#0b1a2e",
          border: `1px solid ${colors.border || "#0e2a45"}`,
          borderRadius: 12,
          boxShadow: "0 20px 50px rgba(0, 0, 0, 0.6), 0 0 20px rgba(0, 229, 255, 0.15)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: "14px 20px",
            borderBottom: `1px solid ${colors.border || "#0e2a45"}`,
            background: "rgba(0, 229, 255, 0.05)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Compass size={18} color="#00e5ff" />
            <div>
              <div style={{ fontSize: 13, fontWeight: 700, color: colors.textPrimary || "#fff", letterSpacing: "0.5px" }}>
                DOA CALIBRATION CONFIGURATION
              </div>
              <div style={{ fontSize: 11, color: colors.textMuted || "#7f93aa" }}>
                Sensor: <strong style={{ color: "#7dd3fc" }}>{sensor.name || sensor.system_id}</strong> ({sensor.system_id})
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            style={{
              background: "transparent",
              border: "none",
              color: colors.textMuted || "#7f93aa",
              cursor: "pointer",
              padding: 4,
            }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} style={{ padding: "18px 20px", display: "flex", flexDirection: "column", gap: 14 }}>
          {error && (
            <div
              style={{
                padding: "8px 12px",
                borderRadius: 6,
                background: "rgba(239, 68, 68, 0.15)",
                border: "1px solid #ef4444",
                color: "#fca5a5",
                fontSize: 12,
                display: "flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              <AlertCircle size={15} />
              <span>{error}</span>
            </div>
          )}

          {/* Version and Reference convention */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: colors.textSecondary, marginBottom: 5 }}>
                CALIBRATION VERSION *
              </label>
              <input
                type="text"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                required
                style={{
                  width: "100%",
                  padding: "7px 10px",
                  borderRadius: 6,
                  background: "rgba(0, 0, 0, 0.3)",
                  border: `1px solid ${colors.border}`,
                  color: colors.textPrimary,
                  fontSize: 12,
                  fontFamily: "monospace",
                }}
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: colors.textSecondary, marginBottom: 5 }}>
                REFERENCE CONVENTION
              </label>
              <select
                value={orientationRef}
                onChange={(e) => setOrientationRef(e.target.value as DFOrientationReference)}
                style={{
                  width: "100%",
                  padding: "7px 10px",
                  borderRadius: 6,
                  background: "rgba(0, 0, 0, 0.3)",
                  border: `1px solid ${colors.border}`,
                  color: colors.textPrimary,
                  fontSize: 12,
                }}
              >
                <option value="TRUE_NORTH">TRUE NORTH (Geographic)</option>
                <option value="MAGNETIC_NORTH">MAGNETIC NORTH</option>
                <option value="SENSOR_BORESIGHT">SENSOR BORESIGHT</option>
              </select>
            </div>
          </div>

          {/* Correction Offset Slider & Presets */}
          <div
            style={{
              padding: "12px",
              background: "rgba(0, 0, 0, 0.25)",
              border: `1px solid ${colors.border}`,
              borderRadius: 8,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
              <label style={{ fontSize: 11, fontWeight: 700, color: colors.textSecondary, display: "flex", alignItems: "center", gap: 6 }}>
                <Sliders size={13} color="#00e5ff" />
                CORRECTION OFFSET (ANGULAR BIAS)
              </label>
              <span style={{ fontSize: 14, fontWeight: 800, color: offset === 0 ? "#94a3b8" : offset > 0 ? "#4ade80" : "#f87171", fontFamily: "monospace" }}>
                {offset > 0 ? `+${Number(offset).toFixed(1)}°` : `${Number(offset).toFixed(1)}°`}
              </span>
            </div>

            <input
              type="range"
              min="-180"
              max="180"
              step="0.1"
              value={offset}
              onChange={(e) => setOffset(parseFloat(e.target.value))}
              style={{ width: "100%", cursor: "pointer", accentColor: "#00e5ff" }}
            />

            <div style={{ display: "flex", gap: 6, marginTop: 8, flexWrap: "wrap", alignItems: "center" }}>
              <span style={{ fontSize: 10, color: colors.textMuted }}>PRESETS:</span>
              {presetOffsets.map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setOffset(p)}
                  style={{
                    padding: "2px 8px",
                    borderRadius: 4,
                    fontSize: 10,
                    cursor: "pointer",
                    background: offset === p ? "#00e5ff22" : "rgba(255,255,255,0.05)",
                    border: `1px solid ${offset === p ? "#00e5ff" : colors.border}`,
                    color: offset === p ? "#00e5ff" : colors.textSecondary,
                  }}
                >
                  {p > 0 ? `+${p}°` : `${p}°`}
                </button>
              ))}
              <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 4 }}>
                <span style={{ fontSize: 10, color: colors.textMuted }}>MANUAL:</span>
                <input
                  type="number"
                  step="0.1"
                  min="-180"
                  max="180"
                  value={offset}
                  onChange={(e) => setOffset(parseFloat(e.target.value) || 0)}
                  style={{
                    width: 65,
                    padding: "2px 4px",
                    borderRadius: 4,
                    background: "rgba(0,0,0,0.4)",
                    border: `1px solid ${colors.border}`,
                    color: "#fff",
                    fontSize: 11,
                    textAlign: "right",
                  }}
                />
              </div>
            </div>
          </div>

          {/* Live Azimuth Calculation Preview */}
          <div
            style={{
              padding: "10px 14px",
              background: "rgba(0, 229, 255, 0.04)",
              border: "1px dashed rgba(0, 229, 255, 0.3)",
              borderRadius: 8,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <span style={{ fontSize: 11, color: colors.textMuted }}>TEST RAW:</span>
              <input
                type="number"
                min="0"
                max="359.9"
                step="1"
                value={previewRaw}
                onChange={(e) => setPreviewRaw(parseFloat(e.target.value) || 0)}
                style={{
                  width: 55,
                  padding: "2px 4px",
                  borderRadius: 4,
                  background: "rgba(0,0,0,0.3)",
                  border: `1px solid ${colors.border}`,
                  color: "#fff",
                  fontSize: 11,
                  textAlign: "center",
                }}
              />
              <span style={{ fontSize: 11, color: colors.textSecondary }}>°</span>
            </div>

            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: colors.textSecondary }}>
              <span>+ ({offset > 0 ? `+${offset.toFixed(1)}` : offset.toFixed(1)}°)</span>
              <ArrowRight size={14} color="#00e5ff" />
              <span style={{ fontWeight: 800, color: "#00e5ff", fontSize: 14 }}>
                {previewCalibrated.toFixed(1)}°
              </span>
              <span style={{ fontSize: 10, color: colors.textMuted }}>(CALIBRATED)</span>
            </div>
          </div>

          {/* Reference DOA and Approver */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
            <div>
              <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: colors.textSecondary, marginBottom: 5 }}>
                REFERENCE BEARING (OPTIONAL)
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="359.9"
                value={referenceDoa}
                onChange={(e) => setReferenceDoa(parseFloat(e.target.value) || 0)}
                style={{
                  width: "100%",
                  padding: "7px 10px",
                  borderRadius: 6,
                  background: "rgba(0, 0, 0, 0.3)",
                  border: `1px solid ${colors.border}`,
                  color: colors.textPrimary,
                  fontSize: 12,
                }}
                placeholder="0.0°"
              />
            </div>

            <div>
              <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: colors.textSecondary, marginBottom: 5 }}>
                APPROVED BY
              </label>
              <input
                type="text"
                value={approvedBy}
                onChange={(e) => setApprovedBy(e.target.value)}
                style={{
                  width: "100%",
                  padding: "7px 10px",
                  borderRadius: 6,
                  background: "rgba(0, 0, 0, 0.3)",
                  border: `1px solid ${colors.border}`,
                  color: colors.textPrimary,
                  fontSize: 12,
                }}
                placeholder="Supervisor username"
              />
            </div>
          </div>

          {/* Notes */}
          <div>
            <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: colors.textSecondary, marginBottom: 5 }}>
              CALIBRATION NOTES & AUDIT REASON
            </label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Annual antenna array recalibration against known transmitter target."
              style={{
                width: "100%",
                padding: "7px 10px",
                borderRadius: 6,
                background: "rgba(0, 0, 0, 0.3)",
                border: `1px solid ${colors.border}`,
                color: colors.textPrimary,
                fontSize: 12,
                resize: "none",
              }}
            />
          </div>

          {/* Footer Actions */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "flex-end",
              gap: 10,
              paddingTop: 8,
              borderTop: `1px solid ${colors.border}`,
            }}
          >
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: "7px 14px",
                borderRadius: 6,
                background: "transparent",
                border: `1px solid ${colors.border}`,
                color: colors.textSecondary,
                fontSize: 12,
                cursor: "pointer",
              }}
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={loading}
              style={{
                padding: "7px 18px",
                borderRadius: 6,
                background: "#00e5ff",
                border: "none",
                color: "#000",
                fontSize: 12,
                fontWeight: 700,
                cursor: loading ? "not-allowed" : "pointer",
                display: "flex",
                alignItems: "center",
                gap: 6,
                opacity: loading ? 0.7 : 1,
              }}
            >
              {loading ? "Activating..." : "Activate Calibration"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
