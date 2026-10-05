import React, { useState, useEffect } from "react";
import { X, Check, AlertTriangle, Sliders, Radio, Compass, MapPin, Layers } from "lucide-react";
import {
  type DFSensorRecord,
  type DFSensorCreate,
  type DFSensorUpdate,
  type DFOrientationReference,
  type DFSensorStatus,
} from "../services/dfIntelligenceApi";

interface Props {
  isOpen: boolean;
  onClose: () => void;
  sensor?: DFSensorRecord | null;
  onSave: (id: string | null, payload: DFSensorCreate | DFSensorUpdate) => Promise<void>;
}

export default function DFSensorConfigModal({ isOpen, onClose, sensor, onSave }: Props) {
  const isEditing = Boolean(sensor && sensor.id);

  const [systemId, setSystemId] = useState("");
  const [name, setName] = useState("");
  const [latitude, setLatitude] = useState<string>("");
  const [longitude, setLongitude] = useState<string>("");
  const [altitude, setAltitude] = useState<string>("");
  const [orientation, setOrientation] = useState<string>("0.0");
  const [orientationReference, setOrientationReference] =
    useState<DFOrientationReference>("TRUE_NORTH");
  const [status, setStatus] = useState<DFSensorStatus>("ACTIVE");
  const [calibrationVersion, setCalibrationVersion] = useState("v1");

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  useEffect(() => {
    if (sensor) {
      setSystemId(sensor.system_id || "");
      setName(sensor.name || "");
      setLatitude(sensor.latitude !== null && sensor.latitude !== undefined ? String(sensor.latitude) : "");
      setLongitude(sensor.longitude !== null && sensor.longitude !== undefined ? String(sensor.longitude) : "");
      setAltitude(sensor.altitude !== null && sensor.altitude !== undefined ? String(sensor.altitude) : "");
      setOrientation(sensor.orientation !== null && sensor.orientation !== undefined ? String(sensor.orientation) : "0.0");
      setOrientationReference(sensor.orientation_reference || "TRUE_NORTH");
      setStatus(sensor.status || "ACTIVE");
      setCalibrationVersion(sensor.calibration_version || "v1");
    } else {
      setSystemId("");
      setName("");
      setLatitude("");
      setLongitude("");
      setAltitude("0.0");
      setOrientation("0.0");
      setOrientationReference("TRUE_NORTH");
      setStatus("ACTIVE");
      setCalibrationVersion("v1");
    }
    setErrorMsg(null);
    setSuccessMsg(null);
  }, [sensor, isOpen]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    // Validation
    const trimmedSysId = systemId.trim();
    const trimmedName = name.trim();

    if (!trimmedSysId) {
      setErrorMsg("System ID is required (e.g. DF_Alpha, Guru1).");
      return;
    }
    if (!trimmedName) {
      setErrorMsg("Display Name is required.");
      return;
    }

    const latNum = latitude.trim() === "" ? null : Number(latitude);
    const lonNum = longitude.trim() === "" ? null : Number(longitude);
    const altNum = altitude.trim() === "" ? null : Number(altitude);
    const orientNum = orientation.trim() === "" ? 0.0 : Number(orientation);

    if (latNum !== null && (isNaN(latNum) || latNum < -90 || latNum > 90)) {
      setErrorMsg("Latitude must be a valid number between -90.0° and 90.0°.");
      return;
    }
    if (lonNum !== null && (isNaN(lonNum) || lonNum < -180 || lonNum > 180)) {
      setErrorMsg("Longitude must be a valid number between -180.0° and 180.0°.");
      return;
    }
    if (orientNum !== null && (isNaN(orientNum) || orientNum < 0 || orientNum > 360)) {
      setErrorMsg("Orientation offset must be between 0.0° and 360.0°.");
      return;
    }

    setIsSubmitting(true);
    try {
      if (isEditing && sensor?.id) {
        const updatePayload: DFSensorUpdate = {
          name: trimmedName,
          latitude: latNum,
          longitude: lonNum,
          altitude: altNum,
          orientation: orientNum,
          orientation_reference: orientationReference,
          status,
          calibration_version: calibrationVersion.trim() || "v1",
        };
        await onSave(sensor.id, updatePayload);
      } else {
        const createPayload: DFSensorCreate = {
          system_id: trimmedSysId,
          name: trimmedName,
          latitude: latNum,
          longitude: lonNum,
          altitude: altNum,
          orientation: orientNum,
          orientation_reference: orientationReference,
          status,
          calibration_version: calibrationVersion.trim() || "v1",
        };
        await onSave(null, createPayload);
      }
      setSuccessMsg("Sensor configuration saved successfully.");
      setTimeout(() => {
        onClose();
      }, 700);
    } catch (err: any) {
      const detail =
        err?.response?.data?.detail ||
        err?.message ||
        "Failed to save DF sensor configuration.";
      setErrorMsg(detail);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "rgba(3, 7, 18, 0.82)",
        backdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          background: "#0b1a2e",
          border: "1px solid #1a3c61",
          borderRadius: 12,
          width: "100%",
          maxWidth: 580,
          boxShadow: "0 20px 40px rgba(0,0,0,0.6), 0 0 20px rgba(0,229,255,0.1)",
          overflow: "hidden",
          display: "flex",
          flexDirection: "column",
          color: "#e2f0ff",
          fontFamily: "inherit",
        }}
      >
        {/* MODAL HEADER */}
        <div
          style={{
            padding: "14px 20px",
            borderBottom: "1px solid #1a3c61",
            background: "rgba(0, 229, 255, 0.04)",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 8,
                background: "rgba(0, 229, 255, 0.12)",
                border: "1px solid rgba(0, 229, 255, 0.3)",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                color: "#00e5ff",
              }}
            >
              <Radio size={18} />
            </div>
            <div>
              <h3
                style={{
                  margin: 0,
                  fontSize: 14,
                  fontWeight: 700,
                  letterSpacing: "0.5px",
                  color: "#e2f0ff",
                }}
              >
                {isEditing ? "EDIT DF SENSOR CONFIGURATION" : "REGISTER DF SENSOR"}
              </h3>
              <p style={{ margin: 0, fontSize: 11, color: "#7f93aa" }}>
                Authoritative sensor geometry, orientation, and calibration
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            style={{
              background: "transparent",
              border: "none",
              color: "#7f93aa",
              cursor: "pointer",
              padding: 6,
              borderRadius: 6,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transition: "all 0.15s ease",
            }}
            title="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* FEEDBACK BANNERS */}
        {errorMsg && (
          <div
            style={{
              padding: "10px 20px",
              background: "rgba(239, 68, 68, 0.12)",
              borderBottom: "1px solid rgba(239, 68, 68, 0.3)",
              display: "flex",
              alignItems: "center",
              gap: 8,
              color: "#f87171",
              fontSize: 12,
            }}
          >
            <AlertTriangle size={16} />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div
            style={{
              padding: "10px 20px",
              background: "rgba(34, 197, 94, 0.12)",
              borderBottom: "1px solid rgba(34, 197, 94, 0.3)",
              display: "flex",
              alignItems: "center",
              gap: 8,
              color: "#4ade80",
              fontSize: 12,
            }}
          >
            <Check size={16} />
            <span>{successMsg}</span>
          </div>
        )}

        {/* FORM BODY */}
        <form onSubmit={handleSubmit} style={{ padding: "18px 20px", overflowY: "auto", maxHeight: "75vh" }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 14 }}>
            {/* SYSTEM ID */}
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: 11,
                  fontWeight: 600,
                  color: "#8ba3c0",
                  marginBottom: 5,
                }}
              >
                SYSTEM ID / TELEMETRY NODE *
              </label>
              <input
                type="text"
                value={systemId}
                disabled={isEditing}
                onChange={(e) => setSystemId(e.target.value)}
                placeholder="e.g. DF_Alpha or Guru1"
                required
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  borderRadius: 6,
                  background: isEditing ? "#060e1a" : "#081524",
                  border: "1px solid #1a3c61",
                  color: isEditing ? "#7f93aa" : "#e2f0ff",
                  fontFamily: "monospace",
                  fontSize: 12,
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
              <span style={{ fontSize: 10, color: "#62778f", marginTop: 3, display: "block" }}>
                {isEditing ? "System ID is immutable once created." : "Must match DF packet system_id."}
              </span>
            </div>

            {/* NAME */}
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: 11,
                  fontWeight: 600,
                  color: "#8ba3c0",
                  marginBottom: 5,
                }}
              >
                DISPLAY NAME *
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. DF Station Alpha"
                required
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  borderRadius: 6,
                  background: "#081524",
                  border: "1px solid #1a3c61",
                  color: "#e2f0ff",
                  fontSize: 12,
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
            </div>

            {/* LATITUDE */}
            <div>
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 11,
                  fontWeight: 600,
                  color: "#8ba3c0",
                  marginBottom: 5,
                }}
              >
                <MapPin size={12} color="#00e5ff" />
                LATITUDE (DEG)
              </label>
              <input
                type="number"
                step="any"
                min="-90"
                max="90"
                value={latitude}
                onChange={(e) => setLatitude(e.target.value)}
                placeholder="e.g. 12.9716"
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  borderRadius: 6,
                  background: "#081524",
                  border: "1px solid #1a3c61",
                  color: "#e2f0ff",
                  fontFamily: "monospace",
                  fontSize: 12,
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
            </div>

            {/* LONGITUDE */}
            <div>
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 11,
                  fontWeight: 600,
                  color: "#8ba3c0",
                  marginBottom: 5,
                }}
              >
                <MapPin size={12} color="#00e5ff" />
                LONGITUDE (DEG)
              </label>
              <input
                type="number"
                step="any"
                min="-180"
                max="180"
                value={longitude}
                onChange={(e) => setLongitude(e.target.value)}
                placeholder="e.g. 77.5946"
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  borderRadius: 6,
                  background: "#081524",
                  border: "1px solid #1a3c61",
                  color: "#e2f0ff",
                  fontFamily: "monospace",
                  fontSize: 12,
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
            </div>

            {/* ALTITUDE */}
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: 11,
                  fontWeight: 600,
                  color: "#8ba3c0",
                  marginBottom: 5,
                }}
              >
                ALTITUDE / HEIGHT (METERS)
              </label>
              <input
                type="number"
                step="any"
                min="-500"
                max="25000"
                value={altitude}
                onChange={(e) => setAltitude(e.target.value)}
                placeholder="e.g. 920.0"
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  borderRadius: 6,
                  background: "#081524",
                  border: "1px solid #1a3c61",
                  color: "#e2f0ff",
                  fontFamily: "monospace",
                  fontSize: 12,
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
            </div>

            {/* ORIENTATION / HEADING OFFSET */}
            <div>
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 11,
                  fontWeight: 600,
                  color: "#8ba3c0",
                  marginBottom: 5,
                }}
              >
                <Compass size={12} color="#00e5ff" />
                HEADING / BORESIGHT OFFSET (0-360°)
              </label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="360"
                value={orientation}
                onChange={(e) => setOrientation(e.target.value)}
                placeholder="0.0"
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  borderRadius: 6,
                  background: "#081524",
                  border: "1px solid #1a3c61",
                  color: "#e2f0ff",
                  fontFamily: "monospace",
                  fontSize: 12,
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
            </div>

            {/* ORIENTATION REFERENCE */}
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: 11,
                  fontWeight: 600,
                  color: "#8ba3c0",
                  marginBottom: 5,
                }}
              >
                ORIENTATION REFERENCE
              </label>
              <select
                value={orientationReference}
                onChange={(e) =>
                  setOrientationReference(e.target.value as DFOrientationReference)
                }
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  borderRadius: 6,
                  background: "#081524",
                  border: "1px solid #1a3c61",
                  color: "#e2f0ff",
                  fontSize: 12,
                  outline: "none",
                  boxSizing: "border-box",
                }}
              >
                <option value="TRUE_NORTH">Geodetic True North (TRUE_NORTH)</option>
                <option value="MAGNETIC_NORTH">Magnetic North (MAGNETIC_NORTH)</option>
                <option value="SENSOR_BORESIGHT">Sensor Array Boresight (SENSOR_BORESIGHT)</option>
              </select>
            </div>

            {/* OPERATIONAL STATUS */}
            <div>
              <label
                style={{
                  display: "block",
                  fontSize: 11,
                  fontWeight: 600,
                  color: "#8ba3c0",
                  marginBottom: 5,
                }}
              >
                OPERATIONAL STATUS
              </label>
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as DFSensorStatus)}
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  borderRadius: 6,
                  background: "#081524",
                  border: "1px solid #1a3c61",
                  color: "#e2f0ff",
                  fontSize: 12,
                  outline: "none",
                  boxSizing: "border-box",
                }}
              >
                <option value="ACTIVE">ACTIVE (Receiving telemetry)</option>
                <option value="INACTIVE">INACTIVE (Temporarily paused)</option>
                <option value="MAINTENANCE">MAINTENANCE (Diagnostics / Calibration)</option>
                <option value="OFFLINE">OFFLINE (Decommissioned)</option>
              </select>
            </div>

            {/* CALIBRATION VERSION */}
            <div style={{ gridColumn: "span 2" }}>
              <label
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 11,
                  fontWeight: 600,
                  color: "#8ba3c0",
                  marginBottom: 5,
                }}
              >
                <Layers size={12} color="#00e5ff" />
                CALIBRATION / CORRECTION PROFILE ID
              </label>
              <input
                type="text"
                value={calibrationVersion}
                onChange={(e) => setCalibrationVersion(e.target.value)}
                placeholder="e.g. v1, v1.2, CAL_Q3_ARRAY"
                style={{
                  width: "100%",
                  padding: "8px 10px",
                  borderRadius: 6,
                  background: "#081524",
                  border: "1px solid #1a3c61",
                  color: "#e2f0ff",
                  fontSize: 12,
                  outline: "none",
                  boxSizing: "border-box",
                }}
              />
              <span style={{ fontSize: 10, color: "#62778f", marginTop: 3, display: "block" }}>
                Specifies the antenna phase calibration table or correction version for accurate AOA.
              </span>
            </div>
          </div>

          {/* ACTIONS */}
          <div
            style={{
              marginTop: 20,
              paddingTop: 14,
              borderTop: "1px solid #1a3c61",
              display: "flex",
              justifyContent: "flex-end",
              gap: 10,
            }}
          >
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              style={{
                padding: "8px 16px",
                borderRadius: 6,
                background: "transparent",
                border: "1px solid #1a3c61",
                color: "#8ba3c0",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Cancel
            </button>

            <button
              type="submit"
              disabled={isSubmitting}
              style={{
                padding: "8px 20px",
                borderRadius: 6,
                background: "#00e5ff",
                border: "none",
                color: "#030d1a",
                fontSize: 12,
                fontWeight: 700,
                cursor: isSubmitting ? "not-allowed" : "pointer",
                display: "flex",
                alignItems: "center",
                gap: 6,
                boxShadow: "0 0 12px rgba(0,229,255,0.3)",
              }}
            >
              {isSubmitting ? (
                <span>Saving...</span>
              ) : (
                <>
                  <Check size={14} />
                  <span>{isEditing ? "Save Changes" : "Register Sensor"}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
