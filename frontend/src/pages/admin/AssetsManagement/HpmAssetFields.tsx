import React from "react";
import { useTheme } from "../../../context/ThemeContext";
import type { AssetRecord } from "../../../api/assets";

/**
 * Admin > Assets fields for an HPM (high power microwave).
 *
 * An HPM is mounted on an APU: the operator picks the APU and the HPM takes that APU's
 * location when saved (the page copies the coordinates). The Modbus/TCP address of the
 * HPM power supply is entered here. Stored on the asset as:
 *   signal_source = APU asset id, ip_address / port = Modbus/TCP endpoint.
 */

export type HpmFormValues = {
  apuId: string;
  ip: string;
  port: string;
  status: string;
};

export const EMPTY_HPM_FORM: HpmFormValues = { apuId: "", ip: "", port: "502", status: "ACTIVE" };

const IPV4 = /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/;

/** Returns field errors for an HPM form (empty object = valid). */
export function validateHpmForm(v: HpmFormValues): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!v.apuId) errors.hpmApuId = "Select the APU this HPM is mounted on.";
  if (!v.ip.trim()) errors.hpmIp = "IP address is required.";
  else if (!IPV4.test(v.ip.trim())) errors.hpmIp = "Enter a valid IPv4 address.";
  const port = Number(v.port);
  if (!v.port.trim()) errors.hpmPort = "Port is required.";
  else if (!Number.isInteger(port) || port < 1 || port > 65535) errors.hpmPort = "Port must be 1-65535.";
  return errors;
}

type Props = {
  values: HpmFormValues;
  onChange: (patch: Partial<HpmFormValues>) => void;
  /** All APU assets (single and dual axis). */
  apuOptions: AssetRecord[];
  errors: Record<string, string>;
  clearError: (field: string) => void;
};

export default function HpmAssetFields({ values, onChange, apuOptions, errors, clearError }: Props) {
  const { theme } = useTheme();

  const field: React.CSSProperties = {
    width: "100%",
    boxSizing: "border-box",
    padding: "9px 11px",
    fontSize: 13,
    borderRadius: theme.radius.md,
    border: `1px solid ${theme.colors.border}`,
    background: theme.colors.surface,
    color: theme.colors.textPrimary,
    outline: "none",
  };
  const label: React.CSSProperties = { fontSize: 12, color: theme.colors.textSecondary };
  const err = (key: string) =>
    errors[key] ? (
      <span role="alert" style={{ color: "#ff4d6d", fontSize: 11 }}>
        {errors[key]}
      </span>
    ) : null;
  const errStyle = (key: string): React.CSSProperties => (errors[key] ? { borderColor: "#ff4d6d" } : {});

  const selected = apuOptions.find((a) => a.id === values.apuId) ?? null;

  return (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
        <label style={label} htmlFor="hpm-apu">
          Mounted on APU*
        </label>
        <select
          id="hpm-apu"
          value={values.apuId}
          onChange={(e) => {
            onChange({ apuId: e.target.value });
            clearError("hpmApuId");
          }}
          style={{ ...field, ...errStyle("hpmApuId") }}
        >
          <option value="">{apuOptions.length ? "Select an APU…" : "No APU assets yet — add an APU first"}</option>
          {apuOptions.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name} ({a.apu_connection_type === "DUAL" ? "dual axis" : "single axis"})
            </option>
          ))}
        </select>
        {err("hpmApuId")}
        {selected && (
          <span style={{ fontSize: 11, color: theme.colors.textSecondary }}>
            The HPM is mounted on <strong>{selected.name}</strong> and is placed wherever that APU is.
            {selected.apu_connection_type !== "DUAL" && " Note: only a dual-axis APU can aim the HPM from DF tracking."}
          </span>
        )}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
        <label style={label} htmlFor="hpm-ip">
          HPM IP address (Modbus/TCP)*
        </label>
        <input
          id="hpm-ip"
          value={values.ip}
          placeholder="e.g. 192.168.0.51"
          onChange={(e) => {
            onChange({ ip: e.target.value });
            clearError("hpmIp");
          }}
          style={{ ...field, ...errStyle("hpmIp") }}
        />
        {err("hpmIp")}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
        <label style={label} htmlFor="hpm-port">
          Port*
        </label>
        <input
          id="hpm-port"
          type="number"
          min={1}
          max={65535}
          value={values.port}
          placeholder="502"
          onChange={(e) => {
            onChange({ port: e.target.value });
            clearError("hpmPort");
          }}
          style={{ ...field, ...errStyle("hpmPort") }}
        />
        {err("hpmPort")}
      </div>

      <div style={{ display: "flex", flexDirection: "column", gap: 4, minWidth: 0 }}>
        <label style={label} htmlFor="hpm-status">
          Status
        </label>
        <select
          id="hpm-status"
          value={values.status}
          onChange={(e) => onChange({ status: e.target.value })}
          style={field}
        >
          <option value="ACTIVE">ACTIVE</option>
          <option value="INACTIVE">INACTIVE</option>
        </select>
      </div>
    </>
  );
}
