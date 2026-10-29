import React, { useState, useEffect, useCallback } from "react";
import { useTheme } from "../../../context/ThemeContext";
import { apuApi, type ApuPort } from "../../../api/apuApi";
import { RefreshCw } from "lucide-react";

interface ComPortSelectorProps {
  value: string;
  onChange: (val: string) => void;
  onClearError?: () => void;
  disabled?: boolean;
}

export const ComPortSelector: React.FC<ComPortSelectorProps> = ({
  value,
  onChange,
  onClearError,
  disabled = false,
}) => {
  const { theme } = useTheme();
  const [ports, setPorts] = useState<ApuPort[]>([]);
  const [isDetecting, setIsDetecting] = useState<boolean>(false);
  const [hasDetected, setHasDetected] = useState<boolean>(false);
  const [detectError, setDetectError] = useState<string | null>(null);
  const [isManual, setIsManual] = useState<boolean>(false);
  const [isInputFocused, setIsInputFocused] = useState<boolean>(false);

  const detectPorts = useCallback(async () => {
    setIsDetecting(true);
    setDetectError(null);
    try {
      const portList = await apuApi.ports();
      const list = Array.isArray(portList) ? portList : [];
      setPorts(list);
      setHasDetected(true);

      // If user hasn't chosen a port yet and exactly one port is detected, auto-select it
      if (!value && list.length === 1) {
        onChange(list[0].device);
        onClearError?.();
      }
    } catch (err: any) {
      console.warn("[ComPortSelector] Port detection failed:", err);
      setDetectError(err?.response?.data?.detail || err?.message || "Failed to detect COM ports");
      setHasDetected(true);
    } finally {
      setIsDetecting(false);
    }
  }, [value, onChange, onClearError]);

  // Auto-detect on mount
  useEffect(() => {
    detectPorts();
  }, []);

  const selectStyle: React.CSSProperties = {
    width: "100%",
    padding: "8px 11px",
    fontSize: "13px",
    background: theme.colors.surface,
    color: theme.colors.textPrimary,
    border: `1px solid ${theme.colors.border}`,
    borderRadius: theme.radius.md,
    fontFamily: theme.typography.fontFamily,
    outline: "none",
    height: "35px",
    minHeight: "35px",
    boxSizing: "border-box",
    lineHeight: "1.2",
    cursor: disabled ? "not-allowed" : "pointer",
  };

  const hasValue = value !== undefined && value !== null && String(value).length > 0;
  const isCustomValue = hasValue && !ports.some((p) => p.device.toUpperCase() === String(value).toUpperCase());

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 4, width: "100%" }}>
      {/* Header with Label and Detect / Action buttons */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          minHeight: 18,
        }}
      >
        <label
          style={{
            fontSize: 12,
            color: theme.colors.textSecondary,
            fontWeight: 500,
          }}
        >
          COM Port {ports.length > 0 && !isManual ? `(${ports.length} detected)` : ""}
        </label>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {/* Toggle between dropdown & manual entry if ports are available */}
          {ports.length > 0 && (
            <button
              type="button"
              onClick={() => setIsManual(!isManual)}
              disabled={disabled}
              style={{
                background: "none",
                border: "none",
                color: theme.colors.primary,
                fontSize: 11,
                cursor: "pointer",
                padding: "0 2px",
                textDecoration: "underline",
              }}
            >
              {isManual ? "Select from list" : "Enter manually"}
            </button>
          )}

          {/* Detect / Refresh Ports Button */}
          <button
            type="button"
            onClick={detectPorts}
            disabled={isDetecting || disabled}
            title="Scan system for available COM ports"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              fontSize: 11,
              padding: "2px 8px",
              borderRadius: 4,
              background: isDetecting ? "rgba(0, 229, 255, 0.08)" : "rgba(0, 229, 255, 0.15)",
              color: isDetecting ? theme.colors.textSecondary : theme.colors.primary,
              border: `1px solid ${isDetecting ? theme.colors.border : "rgba(0, 229, 255, 0.3)"}`,
              cursor: isDetecting || disabled ? "not-allowed" : "pointer",
              transition: "all 0.15s ease",
            }}
          >
            <RefreshCw
              size={11}
              style={{
                animation: isDetecting ? "spin 1s linear infinite" : "none",
              }}
            />
            {isDetecting ? "Detecting..." : "Detect Ports"}
          </button>
        </div>
      </div>

      {/* Main Control: Dropdown or Manual Input */}
      {!isManual && (ports.length > 0 || isDetecting) ? (
        <select
          value={value}
          disabled={disabled || isDetecting}
          onChange={(e) => {
            if (e.target.value === "__MANUAL__") {
              setIsManual(true);
            } else {
              onChange(e.target.value);
              onClearError?.();
            }
          }}
          style={selectStyle}
        >
          {isDetecting && ports.length === 0 ? (
            <option value="">Scanning for COM ports...</option>
          ) : (
            <>
              <option value="">Select COM Port</option>
              {ports.map((p) => (
                <option key={p.device} value={p.device}>
                  {p.device} {p.description ? `— ${p.description}` : ""}
                </option>
              ))}
              {isCustomValue && (
                <option value={value}>
                  {value} (Current / Custom)
                </option>
              )}
              <option value="__MANUAL__">Enter Manually...</option>
            </>
          )}
        </select>
      ) : (
        <div style={{ position: "relative", paddingTop: "14px", display: "flex", flexDirection: "column", width: "100%" }}>
          <label
            style={{
              position: "absolute",
              left: "12px",
              top: isInputFocused || hasValue ? "2px" : "24px",
              fontSize: isInputFocused || hasValue ? "11px" : "13px",
              color: isInputFocused ? theme.colors.primary : theme.colors.textSecondary,
              transition: "all 0.15s ease-out",
              pointerEvents: "none",
              zIndex: 1,
            }}
          >
            COM Port (e.g. COM1, COM4)
          </label>
          <input
            type="text"
            value={value}
            disabled={disabled}
            placeholder={isInputFocused ? "e.g. COM1, COM3" : ""}
            onChange={(e) => {
              onChange(e.target.value);
              onClearError?.();
            }}
            onFocus={() => setIsInputFocused(true)}
            onBlur={() => setIsInputFocused(false)}
            style={{
              width: "100%",
              padding: "8px 12px",
              fontSize: "13px",
              background: theme.colors.surface,
              color: theme.colors.textPrimary,
              border: `1px solid ${isInputFocused ? theme.colors.primary : theme.colors.border}`,
              borderRadius: theme.radius.md,
              fontFamily: theme.typography.fontFamily,
              outline: "none",
              height: "35px",
              boxSizing: "border-box",
            }}
          />
        </div>
      )}

      {/* Helpful Status / Error text */}
      {hasDetected && ports.length === 0 && !isDetecting && (
        <div style={{ fontSize: 11, color: theme.colors.textSecondary, marginTop: 2 }}>
          {detectError ? (
            <span style={{ color: theme.colors.danger }}>{detectError}</span>
          ) : (
            <span>No serial ports detected. Connect device via USB and click &quot;Detect Ports&quot;, or type port manually.</span>
          )}
        </div>
      )}
    </div>
  );
};
