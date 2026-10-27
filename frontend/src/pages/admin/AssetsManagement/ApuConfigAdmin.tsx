
import React, { useMemo, useState } from "react";
import { useTheme } from "../../../context/ThemeContext";

type ConnectionType = "COM" | "IP";
type ApuStatus = "Active" | "Inactive" | "Maintenance";

type ApuConfig = {
  id: string;
  name: string;
  latitude: string;
  longitude: string;
  connectionType: ConnectionType;
  baudRate: string;
  comAddress: string;
  ipAddress: string;
  port: string;
  icon: string;
  color: string;
  status: ApuStatus;
};

type ApuForm = Omit<ApuConfig, "id">;

const EMPTY_FORM: ApuForm = {
  name: "",
  latitude: "",
  longitude: "",
  connectionType: "COM",
  baudRate: "9600",
  comAddress: "",
  ipAddress: "",
  port: "",
  icon: "⬡",
  color: "#2563eb",
  status: "Active",
};

const BAUD_RATES = [
  "1200",
  "2400",
  "4800",
  "9600",
  "14400",
  "19200",
  "38400",
  "57600",
  "115200",
];

const ICON_OPTIONS = ["⬡", "◈", "◆", "●", "▲", "✦", "⌖", "▣"];

export default function ApuConfigAdmin() {
  const { theme } = useTheme();

  const [items, setItems] = useState<ApuConfig[]>([]);
  const [activeMode, setActiveMode] = useState<ConnectionType>("COM");
  const [search, setSearch] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<ApuForm>({ ...EMPTY_FORM });
  const [error, setError] = useState("");

  const colors = theme.colors;
  const spacing = theme.spacing;

  const inputStyle: React.CSSProperties = {
    width: "100%",
    minWidth: 0,
    boxSizing: "border-box",
    padding: "9px 11px",
    borderRadius: theme.radius.md,
    border: `1px solid ${colors.border}`,
    background: colors.surface,
    color: colors.textPrimary,
    fontSize: 13,
    outline: "none",
  };

  const labelStyle: React.CSSProperties = {
    display: "block",
    marginBottom: 6,
    color: colors.textSecondary,
    fontSize: 12,
    fontWeight: 600,
  };

  const buttonStyle: React.CSSProperties = {
    border: `1px solid ${colors.border}`,
    borderRadius: theme.radius.md,
    padding: "8px 12px",
    background: colors.surface,
    color: colors.textPrimary,
    fontSize: 13,
    fontWeight: 600,
    cursor: "pointer",
  };

  const primaryButtonStyle: React.CSSProperties = {
    ...buttonStyle,
    border: "none",
    color: "#fff",
    background:
      theme.mode === "dark"
        ? "linear-gradient(135deg,#00E5FF,#0077FF)"
        : "linear-gradient(135deg,#2563EB,#3B82F6)",
    boxShadow:
      theme.mode === "dark"
        ? "0 6px 18px rgba(0,229,255,.18)"
        : "0 6px 18px rgba(37,99,235,.16)",
  };

  const cardStyle: React.CSSProperties = {
    background: colors.surface,
    border: `1px solid ${colors.border}`,
    borderRadius: theme.radius.lg,
  };

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();

    return items.filter((item) => {
      const matchesMode = item.connectionType === activeMode;
      const searchableText = [
        item.id,
        item.name,
        item.latitude,
        item.longitude,
        item.baudRate,
        item.comAddress,
        item.ipAddress,
        item.port,
        item.status,
      ]
        .join(" ")
        .toLowerCase();

      return matchesMode && searchableText.includes(query);
    });
  }, [items, activeMode, search]);

  const updateForm = <K extends keyof ApuForm>(
    key: K,
    value: ApuForm[K],
  ) => {
    setForm((current) => ({ ...current, [key]: value }));
    setError("");
  };

  const openCreate = () => {
    setEditingId(null);
    setForm({ ...EMPTY_FORM, connectionType: activeMode });
    setError("");
    setShowForm(true);
  };

  const openEdit = (item: ApuConfig) => {
    const { id, ...values } = item;

    setEditingId(id);
    setForm(values);
    setError("");
    setShowForm(true);
  };

  const saveForm = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const latitude = Number(form.latitude);
    const longitude = Number(form.longitude);

    if (!form.name.trim()) {
      setError("Please enter an APU name.");
      return;
    }

    if (
      !form.latitude.trim() ||
      !form.longitude.trim() ||
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      latitude < -90 ||
      latitude > 90 ||
      longitude < -180 ||
      longitude > 180
    ) {
      setError(
        "Enter a valid latitude (-90 to 90) and longitude (-180 to 180).",
      );
      return;
    }

    if (form.connectionType === "COM") {
      if (
        !form.baudRate ||
        !form.comAddress.trim() ||
        !/^\d+$/.test(form.comAddress)
      ) {
        setError("Select a baud rate and enter a numeric COM address.");
        return;
      }
    }

    if (form.connectionType === "IP") {
      const validIp =
        /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/.test(
          form.ipAddress.trim(),
        );

      const portNumber = Number(form.port);

      if (
        !validIp ||
        !form.port.trim() ||
        !Number.isInteger(portNumber) ||
        portNumber < 1 ||
        portNumber > 65535
      ) {
        setError(
          "Enter a valid IPv4 address and a port between 1 and 65535.",
        );
        return;
      }
    }

    if (!/^#[0-9A-Fa-f]{6}$/.test(form.color)) {
      setError("Please select a valid color.");
      return;
    }

    if (editingId) {
      setItems((current) =>
        current.map((item) =>
          item.id === editingId ? { ...form, id: editingId } : item,
        ),
      );
    } else {
      setItems((current) => [
        ...current,
        {
          ...form,
          id: `APU-${Date.now().toString().slice(-6)}`,
        },
      ]);
    }

    setShowForm(false);
    setEditingId(null);
    setError("");
  };

  const deleteItem = (id: string) => {
    if (window.confirm("Delete this APU configuration?")) {
      setItems((current) => current.filter((item) => item.id !== id));
    }
  };

  const switchMode = (mode: ConnectionType) => {
    setActiveMode(mode);
    setSearch("");
  };

  return (
    <div
      style={{
        color: colors.textPrimary,
        display: "flex",
        flexDirection: "column",
        gap: spacing.lg,
        width: "100%",
        minWidth: 0,
      }}
    >
      {/* Page heading */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        <div>
          <div
            style={{
              fontSize: 21,
              fontWeight: 700,
              letterSpacing: "-0.3px",
            }}
          >
            APU Configuration Admin
          </div>

          <div
            style={{
              marginTop: 5,
              color: colors.textSecondary,
              fontSize: 13,
            }}
          >
            Configure APU location, connection, appearance, and status.
          </div>
        </div>

        <button
          type="button"
          style={primaryButtonStyle}
          onClick={openCreate}
        >
          ＋ Add APU
        </button>
      </div>

      {/* Search and connection mode */}
      <div
        style={{
          ...cardStyle,
          padding: 16,
          display: "flex",
          alignItems: "center",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div
          style={{
            display: "flex",
            gap: 6,
            padding: 4,
            border: `1px solid ${colors.border}`,
            borderRadius: theme.radius.md,
            background: colors.surfaceAlt,
          }}
        >
          {(["COM", "IP"] as ConnectionType[]).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => switchMode(mode)}
              style={{
                ...buttonStyle,
                border: "1px solid transparent",
                background:
                  activeMode === mode ? colors.primary : "transparent",
                color:
                  activeMode === mode ? "#fff" : colors.textSecondary,
                minWidth: 112,
              }}
            >
              {mode === "COM" ? "⌁  COM" : "⌘  IP Address"}
            </button>
          ))}
        </div>

        <div style={{ flex: "1 1 220px", minWidth: 180 }}>
          <input
            aria-label="Search APU configurations"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search by name, address, or status..."
            style={inputStyle}
          />
        </div>

        <div style={{ color: colors.textSecondary, fontSize: 12 }}>
          {filteredItems.length}{" "}
          {filteredItems.length === 1
            ? "configuration"
            : "configurations"}
        </div>
      </div>

      {/* Configuration table */}
      <div style={{ ...cardStyle, overflow: "hidden" }}>
        <div
          style={{
            padding: "14px 16px",
            borderBottom: `1px solid ${colors.border}`,
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
          }}
        >
          <div style={{ fontWeight: 700 }}>
            {activeMode === "COM"
              ? "COM Configurations"
              : "IP Address Configurations"}
          </div>

          <span style={{ color: colors.textSecondary, fontSize: 12 }}>
            APU devices
          </span>
        </div>

        <div style={{ width: "100%", overflowX: "auto" }}>
          <table
            style={{
              width: "100%",
              borderCollapse: "collapse",
              minWidth: 950,
              fontSize: 13,
            }}
          >
            <thead>
              <tr
                style={{
                  background: colors.surfaceAlt,
                  color: colors.textSecondary,
                  textAlign: "left",
                }}
              >
                {[
                  "Location",
                  "Name",
                  activeMode === "COM" ? "Baud Rate" : "IP Address",
                  activeMode === "COM" ? "COM Address" : "Port",
                  "Icon",
                  "Color",
                  "Status",
                  "Actions",
                ].map((heading) => (
                  <th
                    key={heading}
                    style={{
                      padding: "12px 14px",
                      borderBottom: `1px solid ${colors.border}`,
                      fontWeight: 700,
                      whiteSpace: "nowrap",
                    }}
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {filteredItems.length === 0 ? (
                <tr>
                  <td
                    colSpan={8}
                    style={{
                      padding: "38px 16px",
                      textAlign: "center",
                      color: colors.textSecondary,
                    }}
                  >
                    <div style={{ fontSize: 24, marginBottom: 8 }}>⌕</div>

                    <div
                      style={{
                        color: colors.textPrimary,
                        fontWeight: 600,
                      }}
                    >
                      No {activeMode === "COM" ? "COM" : "IP"} configurations
                      yet
                    </div>

                    <div style={{ marginTop: 5 }}>
                      Select “Add APU” to create your first configuration.
                    </div>
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => (
                  <tr key={item.id}>
                    <td
                      style={{
                        padding: "13px 14px",
                        borderBottom: `1px solid ${colors.border}`,
                        whiteSpace: "nowrap",
                      }}
                    >
                      <div>
                        {item.latitude}, {item.longitude}
                      </div>
                      <div
                        style={{
                          color: colors.textSecondary,
                          fontSize: 11,
                          marginTop: 3,
                        }}
                      >
                        {item.id}
                      </div>
                    </td>

                    <td
                      style={{
                        padding: "13px 14px",
                        borderBottom: `1px solid ${colors.border}`,
                        fontWeight: 600,
                      }}
                    >
                      {item.name}
                    </td>

                    <td
                      style={{
                        padding: "13px 14px",
                        borderBottom: `1px solid ${colors.border}`,
                      }}
                    >
                      {activeMode === "COM" ? item.baudRate : item.ipAddress}
                    </td>

                    <td
                      style={{
                        padding: "13px 14px",
                        borderBottom: `1px solid ${colors.border}`,
                      }}
                    >
                      {activeMode === "COM" ? item.comAddress : item.port}
                    </td>

                    <td
                      style={{
                        padding: "13px 14px",
                        borderBottom: `1px solid ${colors.border}`,
                        fontSize: 18,
                      }}
                    >
                      {item.icon}
                    </td>

                    <td
                      style={{
                        padding: "13px 14px",
                        borderBottom: `1px solid ${colors.border}`,
                        whiteSpace: "nowrap",
                      }}
                    >
                      <span
                        style={{
                          display: "inline-block",
                          width: 17,
                          height: 17,
                          borderRadius: 5,
                          background: item.color,
                          border: `1px solid ${colors.border}`,
                          verticalAlign: "middle",
                          marginRight: 7,
                        }}
                      />
                      <span style={{ color: colors.textSecondary }}>
                        {item.color.toUpperCase()}
                      </span>
                    </td>

                    <td
                      style={{
                        padding: "13px 14px",
                        borderBottom: `1px solid ${colors.border}`,
                      }}
                    >
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 6,
                          padding: "4px 9px",
                          borderRadius: 20,
                          fontSize: 11,
                          fontWeight: 700,
                          color:
                            item.status === "Active"
                              ? "#16a34a"
                              : item.status === "Maintenance"
                                ? "#d97706"
                                : colors.textSecondary,
                          background:
                            item.status === "Active"
                              ? "rgba(22,163,74,.10)"
                              : item.status === "Maintenance"
                                ? "rgba(217,119,6,.12)"
                                : colors.surfaceAlt,
                        }}
                      >
                        <span
                          style={{
                            width: 6,
                            height: 6,
                            borderRadius: "50%",
                            background: "currentColor",
                          }}
                        />
                        {item.status}
                      </span>
                    </td>

                    <td
                      style={{
                        padding: "13px 14px",
                        borderBottom: `1px solid ${colors.border}`,
                        whiteSpace: "nowrap",
                      }}
                    >
                      <button
                        type="button"
                        aria-label={`Edit ${item.name}`}
                        title="Edit"
                        style={{
                          ...buttonStyle,
                          padding: "6px 9px",
                          marginRight: 6,
                        }}
                        onClick={() => openEdit(item)}
                      >
                        ✎
                      </button>

                      <button
                        type="button"
                        aria-label={`Delete ${item.name}`}
                        title="Delete"
                        style={{
                          ...buttonStyle,
                          padding: "6px 9px",
                          color: colors.danger,
                        }}
                        onClick={() => deleteItem(item.id)}
                      >
                        ⌫
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add/Edit modal */}
      {showForm && (
        <div
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setShowForm(false);
            }
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 1000,
            background: "rgba(0,0,0,.48)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 18,
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="apu-form-title"
            style={{
              width: "min(760px, 100%)",
              maxHeight: "90vh",
              overflowY: "auto",
              background: colors.surface,
              border: `1px solid ${colors.border}`,
              borderRadius: theme.radius.lg,
              boxShadow: "0 24px 70px rgba(0,0,0,.25)",
            }}
          >
            <div
              style={{
                padding: "18px 20px",
                borderBottom: `1px solid ${colors.border}`,
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                gap: 12,
              }}
            >
              <div>
                <div
                  id="apu-form-title"
                  style={{ fontSize: 17, fontWeight: 700 }}
                >
                  {editingId
                    ? "Edit APU Configuration"
                    : "Add APU Configuration"}
                </div>

                <div
                  style={{
                    fontSize: 12,
                    color: colors.textSecondary,
                    marginTop: 4,
                  }}
                >
                  Connection mode:{" "}
                  {form.connectionType === "COM" ? "COM / Serial" : "IP Address"}
                </div>
              </div>

              <button
                type="button"
                style={buttonStyle}
                onClick={() => setShowForm(false)}
                aria-label="Close form"
              >
                ✕
              </button>
            </div>

            <form onSubmit={saveForm} style={{ padding: 20 }}>
              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
                  gap: 16,
                }}
              >
                <label style={labelStyle}>
                  Connection Type
                  <select
                    value={form.connectionType}
                    onChange={(event) =>
                      updateForm(
                        "connectionType",
                        event.target.value as ConnectionType,
                      )
                    }
                    style={{
                      ...inputStyle,
                      display: "block",
                      marginTop: 6,
                    }}
                  >
                    <option value="COM">COM</option>
                    <option value="IP">IP Address</option>
                  </select>
                </label>

                <label style={labelStyle}>
                  Name *
                  <input
                    value={form.name}
                    onChange={(event) =>
                      updateForm("name", event.target.value)
                    }
                    placeholder="Enter APU name"
                    style={{
                      ...inputStyle,
                      display: "block",
                      marginTop: 6,
                    }}
                  />
                </label>

                <label style={labelStyle}>
                  Latitude *
                  <input
                    type="number"
                    step="any"
                    min="-90"
                    max="90"
                    value={form.latitude}
                    onChange={(event) =>
                      updateForm("latitude", event.target.value)
                    }
                    placeholder="e.g. 18.5204"
                    style={{
                      ...inputStyle,
                      display: "block",
                      marginTop: 6,
                    }}
                  />
                </label>

                <label style={labelStyle}>
                  Longitude *
                  <input
                    type="number"
                    step="any"
                    min="-180"
                    max="180"
                    value={form.longitude}
                    onChange={(event) =>
                      updateForm("longitude", event.target.value)
                    }
                    placeholder="e.g. 73.8567"
                    style={{
                      ...inputStyle,
                      display: "block",
                      marginTop: 6,
                    }}
                  />
                </label>

                {form.connectionType === "COM" ? (
                  <>
                    <label style={labelStyle}>
                      Baud Rate *
                      <select
                        value={form.baudRate}
                        onChange={(event) =>
                          updateForm("baudRate", event.target.value)
                        }
                        style={{
                          ...inputStyle,
                          display: "block",
                          marginTop: 6,
                        }}
                      >
                        {BAUD_RATES.map((rate) => (
                          <option key={rate} value={rate}>
                            {rate}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label style={labelStyle}>
                      COM Address * (numeric)
                      <input
                        type="number"
                        min="0"
                        step="1"
                        value={form.comAddress}
                        onChange={(event) =>
                          updateForm("comAddress", event.target.value)
                        }
                        placeholder="Enter numeric address"
                        style={{
                          ...inputStyle,
                          display: "block",
                          marginTop: 6,
                        }}
                      />
                    </label>
                  </>
                ) : (
                  <>
                    <label style={labelStyle}>
                      IP Address *
                      <input
                        value={form.ipAddress}
                        onChange={(event) =>
                          updateForm("ipAddress", event.target.value)
                        }
                        placeholder="e.g. 192.168.1.10"
                        style={{
                          ...inputStyle,
                          display: "block",
                          marginTop: 6,
                        }}
                      />
                    </label>

                    <label style={labelStyle}>
                      Port *
                      <input
                        type="number"
                        min="1"
                        max="65535"
                        step="1"
                        value={form.port}
                        onChange={(event) =>
                          updateForm("port", event.target.value)
                        }
                        placeholder="e.g. 8080"
                        style={{
                          ...inputStyle,
                          display: "block",
                          marginTop: 6,
                        }}
                      />
                    </label>
                  </>
                )}

                <label style={labelStyle}>
                  Icon
                  <select
                    value={form.icon}
                    onChange={(event) =>
                      updateForm("icon", event.target.value)
                    }
                    style={{
                      ...inputStyle,
                      display: "block",
                      marginTop: 6,
                    }}
                  >
                    {ICON_OPTIONS.map((icon) => (
                      <option key={icon} value={icon}>
                        {icon}
                      </option>
                    ))}
                  </select>
                </label>

                <label style={labelStyle}>
                  Color
                  <div
                    style={{
                      display: "flex",
                      gap: 9,
                      alignItems: "center",
                      marginTop: 6,
                    }}
                  >
                    <input
                      type="color"
                      value={form.color}
                      onChange={(event) =>
                        updateForm("color", event.target.value)
                      }
                      aria-label="APU color"
                      style={{
                        width: 48,
                        height: 36,
                        padding: 3,
                        border: `1px solid ${colors.border}`,
                        borderRadius: theme.radius.md,
                        background: colors.surface,
                      }}
                    />

                    <input
                      value={form.color}
                      onChange={(event) =>
                        updateForm("color", event.target.value)
                      }
                      pattern="^#[0-9A-Fa-f]{6}$"
                      aria-label="Hex color code"
                      style={inputStyle}
                    />
                  </div>
                </label>

                <label style={labelStyle}>
                  Status
                  <select
                    value={form.status}
                    onChange={(event) =>
                      updateForm("status", event.target.value as ApuStatus)
                    }
                    style={{
                      ...inputStyle,
                      display: "block",
                      marginTop: 6,
                    }}
                  >
                    <option value="Active">Active</option>
                    <option value="Inactive">Inactive</option>
                    <option value="Maintenance">Maintenance</option>
                  </select>
                </label>
              </div>

              {error && (
                <div
                  role="alert"
                  style={{
                    marginTop: 14,
                    color: colors.danger,
                    fontSize: 12,
                  }}
                >
                  {error}
                </div>
              )}

              <div
                style={{
                  display: "flex",
                  justifyContent: "flex-end",
                  gap: 9,
                  marginTop: 22,
                  paddingTop: 16,
                  borderTop: `1px solid ${colors.border}`,
                }}
              >
                <button
                  type="button"
                  style={buttonStyle}
                  onClick={() => setShowForm(false)}
                >
                  Cancel
                </button>

                <button type="submit" style={primaryButtonStyle}>
                  {editingId ? "Save Changes" : "Add APU"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
