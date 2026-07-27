import { memo, useMemo, useState } from "react";
import Card from "../../../components/ui/Card";
import { useTheme } from "../../../context/ThemeContext";
import type { DetectedSignal } from "../types/signalAnalyzer.types";

// ---------------------------------------------------------------------------
// Mock data — 14 realistic records
// ---------------------------------------------------------------------------
export const MOCK_DETECTED_SIGNALS: DetectedSignal[] = [
  {
    id: "1",
    time: "14:28:41",
    type: "UHF Comm",
    band: "UHF",
    frequency: "155.125 MHz",
    bandwidth: "12.5 kHz",
    modulation: "FM",
    identification: "CH.Mil.Ch-3",
    receiver: "China Army Link",
    strength: "-63 dBm",
    strengthDbm: -63,
    gpsCoordinates: "27.0840° N, 93.6450° E",
  },
  {
    id: "2",
    time: "14:28:39",
    type: "Drone Signal",
    band: "UHF",
    frequency: "5.825 GHz",
    bandwidth: "5 MHz",
    modulation: "OFDM",
    identification: "DJI Phantom 4",
    receiver: "DJI Tactical Radio",
    strength: "-62 dBm",
    strengthDbm: -62,
    gpsCoordinates: "27.9840° N, 93.6450° E",
  },
  {
    id: "3",
    time: "14:28:38",
    type: "TETRA",
    band: "UHF",
    frequency: "380.300 MHz",
    bandwidth: "25 kHz",
    modulation: "π/4-DQPSK",
    identification: "TETRA Network 233",
    receiver: "Base Station-08",
    strength: "-68 dBm",
    strengthDbm: -68,
    gpsCoordinates: "27.3847° N, 94.7622° E",
  },
  {
    id: "4",
    time: "14:28:36",
    type: "PMR",
    band: "UHF",
    frequency: "446.006 MHz",
    bandwidth: "12.5 kHz",
    modulation: "FM",
    identification: "Local PMR Ch-13",
    receiver: "Police Central Unit",
    strength: "-71 dBm",
    strengthDbm: -71,
    gpsCoordinates: "27.0727° N, 94.1027° E",
  },
  {
    id: "5",
    time: "14:28:35",
    type: "LoRa/LoRaWAN",
    band: "UHF",
    frequency: "915.200 MHz",
    bandwidth: "125 kHz",
    modulation: "LoRa SF7",
    identification: "IoT Device Channel",
    receiver: "IoT GW Link",
    strength: "-75 dBm",
    strengthDbm: -75,
    gpsCoordinates: "27.5812° N, 93.9876° E",
  },
  {
    id: "6",
    time: "14:28:32",
    type: "Unknown",
    band: "UHF",
    frequency: "1.176 GHz",
    bandwidth: "20 MHz",
    modulation: "USB",
    identification: "Unidentified Signal",
    receiver: "Unknown System",
    strength: "-86 dBm",
    strengthDbm: -86,
    gpsCoordinates: "28.0007° N, 96.3809° E",
  },
  {
    id: "7",
    time: "14:28:29",
    type: "UHF Comm",
    band: "UHF",
    frequency: "433.500 MHz",
    bandwidth: "25 kHz",
    modulation: "FM",
    identification: "CH.Mil.UHF",
    receiver: "China Army Comm",
    strength: "-63 dBm",
    strengthDbm: -63,
    gpsCoordinates: "27.0840° N, 93.6450° E",
  },
  {
    id: "8",
    time: "14:28:24",
    type: "Drone Signal",
    band: "UHF",
    frequency: "2.422 GHz",
    bandwidth: "2 MHz",
    modulation: "FHSS",
    identification: "Autel EVO II",
    receiver: "Drone Telemetry Link",
    strength: "-71 dBm",
    strengthDbm: -71,
    gpsCoordinates: "27.8840° N, 93.6450° E",
  },
  {
    id: "9",
    time: "14:28:19",
    type: "HF Comm",
    band: "HF",
    frequency: "7.150 MHz",
    bandwidth: "3 kHz",
    modulation: "USB",
    identification: "HF Voice Channel",
    receiver: "HF Base Station",
    strength: "-78 dBm",
    strengthDbm: -78,
    gpsCoordinates: "27.1230° N, 92.8450° E",
  },
  {
    id: "10",
    time: "14:28:15",
    type: "TETRA",
    band: "UHF",
    frequency: "395.100 MHz",
    bandwidth: "25 kHz",
    modulation: "π/4-DQPSK",
    identification: "TETRA Network 235",
    receiver: "Base Station-12",
    strength: "-69 dBm",
    strengthDbm: -69,
    gpsCoordinates: "27.6212° N, 95.1234° E",
  },
  {
    id: "11",
    time: "14:28:09",
    type: "Satellite",
    band: "SHF",
    frequency: "10.950 GHz",
    bandwidth: "36 MHz",
    modulation: "QPSK",
    identification: "SATCOM Uplink",
    receiver: "Satellite Terminal A",
    strength: "-80 dBm",
    strengthDbm: -80,
    gpsCoordinates: "27.4500° N, 94.3300° E",
  },
  {
    id: "12",
    time: "14:28:04",
    type: "VHF Comm",
    band: "VHF",
    frequency: "138.750 MHz",
    bandwidth: "25 kHz",
    modulation: "AM",
    identification: "ATC Voice CH",
    receiver: "Airfield Receiver",
    strength: "-58 dBm",
    strengthDbm: -58,
    gpsCoordinates: "27.2300° N, 93.9100° E",
  },
  {
    id: "13",
    time: "14:27:58",
    type: "Drone Signal",
    band: "ISM",
    frequency: "5.745 GHz",
    bandwidth: "10 MHz",
    modulation: "OFDM",
    identification: "DJI Mavic 3",
    receiver: "DJI Tactical Radio",
    strength: "-66 dBm",
    strengthDbm: -66,
    gpsCoordinates: "27.9100° N, 94.1200° E",
  },
  {
    id: "14",
    time: "14:27:51",
    type: "LoRa/LoRaWAN",
    band: "UHF",
    frequency: "868.100 MHz",
    bandwidth: "125 kHz",
    modulation: "LoRa SF10",
    identification: "Border Sensor Node",
    receiver: "IoT Gateway-03",
    strength: "-77 dBm",
    strengthDbm: -77,
    gpsCoordinates: "27.6800° N, 95.4500° E",
  },
];

// ---------------------------------------------------------------------------
// Strength colour helper
// ---------------------------------------------------------------------------
function strengthColor(dbm: number): string {
  if (dbm >= -65) return "#22c55e"; // strong — green
  if (dbm >= -75) return "#facc15"; // medium — yellow
  return "#ef4444";                  // weak — red
}

// Signal type badge colour map
const TYPE_COLORS: Record<string, string> = {
  "Drone Signal": "#a855f7",
  TETRA: "#22c55e",
  PMR: "#f43f5e",
  "LoRa/LoRaWAN": "#38bdf8",
  "UHF Comm": "#00e5ff",
  "VHF Comm": "#00e5ff",
  "HF Comm": "#facc15",
  Unknown: "#94a3b8",
  Satellite: "#38bdf8",
};

function typeBadgeColor(type: string): string {
  return TYPE_COLORS[type] ?? "#94a3b8";
}

// ---------------------------------------------------------------------------
// Column header list
// ---------------------------------------------------------------------------
const COLUMNS = [
  "Time",
  "Type",
  "Band",
  "Frequency",
  "Bandwidth",
  "Modulation",
  "Identification",
  "Receiver",
  "Strength",
  "GPS Coordinates",
];

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
interface Props {
  onSelectSignal: (signal: DetectedSignal) => void;
  selectedId: string | null;
  signals: DetectedSignal[];
}

function DetectedSignalsTable({ onSelectSignal, selectedId, signals }: Props) {
  const { theme } = useTheme();

  const thStyle: React.CSSProperties = {
    textAlign: "left",
    padding: "10px 12px",
    borderBottom: `1px solid ${theme.colors.border}`,
    fontWeight: 600,
    fontSize: "12px",
    color: theme.colors.primary,
    whiteSpace: "nowrap",
    background: theme.colors.surfaceAlt,
    fontFamily: theme.typography.fontFamily,
    letterSpacing: "0.5px",
  };

  const tdStyle = (selected: boolean): React.CSSProperties => ({
    padding: "8px 12px",
    fontSize: "12px",
    whiteSpace: "nowrap",
    color: selected ? "#ffffff" : theme.colors.textPrimary,
    borderBottom: `1px solid ${theme.colors.border}`,
  });

  return (
    <Card
      style={{
        display: "flex",
        flexDirection: "column",
        minHeight: 0,
        height: "100%",
        maxHeight: "100%",
        overflow: "hidden",
        padding: "16px",
      }}
    >
      {/* Header */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          marginBottom: 12,
          flexShrink: 0,
        }}
      >
        {/* Green live indicator */}
        <span
          style={{
            display: "inline-block",
            width: 8,
            height: 8,
            borderRadius: "50%",
            background: theme.colors.success,
            boxShadow: `0 0 6px ${theme.colors.success}`,
            flexShrink: 0,
          }}
        />
        <span
          style={{
            fontWeight: 600,
            fontSize: "15px",
            color: theme.colors.primary,
            fontFamily: theme.typography.fontFamily,
            letterSpacing: "0.8px",
            textTransform: "uppercase" as const,
          }}
        >
          Detected Signals
        </span>
        <span
          style={{
            fontSize: "11px",
            color: theme.colors.textSecondary,
            fontWeight: 500,
            fontFamily: theme.typography.fontFamily,
          }}
        >
          (Live Feed)
        </span>
        <span
          style={{
            marginLeft: "auto",
            fontSize: "11px",
            color: theme.colors.textSecondary,
            fontFamily: theme.typography.fontFamily,
          }}
        >
          {signals.length} signals
        </span>
      </div>

      {/* Scrollable table wrapper — flex:1 fills remaining card height, overflow clips to show 10 rows */}
      <div style={{ overflow: "auto", flex: 1, minHeight: 0 }}>
        <table
          style={{
            width: "100%",
            borderCollapse: "collapse",
            tableLayout: "auto",
          }}
        >
          <thead style={{ position: "sticky", top: 0, zIndex: 10 }}>
            <tr>
              {COLUMNS.map((col) => (
                <th key={col} style={thStyle}>
                  {col}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {signals.length === 0 ? (
              <tr>
                <td colSpan={10} style={{
                  padding: "40px 20px",
                  textAlign: "center",
                  color: theme.colors.textSecondary,
                  fontFamily: theme.typography.fontFamily,
                  fontSize: "13px",
                }}>
                  No matching data found
                </td>
              </tr>
            ) : (
              signals.map((sig) => {
                const isSelected = sig.id === selectedId;
              const rowBg = isSelected
                ? `${theme.colors.primary}22`
                : "transparent";
              const accent = typeBadgeColor(sig.type);

              return (
                <tr
                  key={sig.id}
                  onClick={() => onSelectSignal(sig)}
                  style={{
                    background: rowBg,
                    cursor: "pointer",
                    transition: "background 0.15s ease",
                    outline: isSelected
                      ? `1px solid ${theme.colors.primary}66`
                      : "none",
                  }}
                  onMouseEnter={(e) => {
                    if (!isSelected)
                      (e.currentTarget as HTMLElement).style.background =
                        `${theme.colors.primary}11`;
                  }}
                  onMouseLeave={(e) => {
                    if (!isSelected)
                      (e.currentTarget as HTMLElement).style.background =
                        "transparent";
                  }}
                >
                  {/* Time */}
                  <td style={tdStyle(isSelected)}>
                    <span
                      style={{
                        color: theme.colors.textSecondary,
                        fontFamily: "monospace",
                        fontSize: "12px",
                      }}
                    >
                      {sig.time}
                    </span>
                  </td>

                  {/* Type badge */}
                  <td style={tdStyle(isSelected)}>
                    <span
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        padding: "2px 8px",
                        borderRadius: 4,
                        fontSize: "10px",
                        fontWeight: 700,
                        background: `${accent}22`,
                        color: accent,
                        border: `1px solid ${accent}55`,
                        whiteSpace: "nowrap",
                        fontFamily: theme.typography.fontFamily,
                      }}
                    >
                      {sig.type === "Drone Signal" && "🚁 "}
                      {sig.type}
                    </span>
                  </td>

                  {/* Band */}
                  <td style={tdStyle(isSelected)}>
                    <span
                      style={{
                        color: theme.colors.textSecondary,
                        fontSize: "12px",
                        fontWeight: 500,
                        fontFamily: theme.typography.fontFamily,
                      }}
                    >
                      {sig.band}
                    </span>
                  </td>

                  {/* Frequency */}
                  <td style={tdStyle(isSelected)}>
                    <span
                      style={{
                        color: theme.colors.textPrimary,
                        fontWeight: 600,
                        fontFamily: "monospace",
                        fontSize: "12px",
                      }}
                    >
                      {sig.frequency}
                    </span>
                  </td>

                  {/* Bandwidth */}
                  <td style={tdStyle(isSelected)}>
                    <span style={{ color: theme.colors.textSecondary, fontSize: "12px", fontFamily: "monospace" }}>
                      {sig.bandwidth}
                    </span>
                  </td>

                  {/* Modulation */}
                  <td style={tdStyle(isSelected)}>
                    <span
                      style={{
                        color: "#38bdf8",
                        fontWeight: 600,
                        fontSize: "12px",
                        fontFamily: theme.typography.fontFamily,
                      }}
                    >
                      {sig.modulation}
                    </span>
                  </td>

                  {/* Identification */}
                  <td style={tdStyle(isSelected)}>
                    <span
                      style={{
                        color: theme.colors.textPrimary,
                        fontWeight: 600,
                        fontSize: "12px",
                        fontFamily: theme.typography.fontFamily,
                      }}
                    >
                      {sig.identification}
                    </span>
                  </td>

                  {/* Receiver */}
                  <td style={tdStyle(isSelected)}>
                    <span
                      style={{
                        color: theme.colors.textSecondary,
                        fontSize: "12px",
                        fontFamily: theme.typography.fontFamily,
                      }}
                    >
                      {sig.receiver}
                    </span>
                  </td>

                  {/* Strength */}
                  <td style={tdStyle(isSelected)}>
                    <span
                      style={{
                        color: strengthColor(sig.strengthDbm),
                        fontWeight: 700,
                        fontFamily: "monospace",
                        fontSize: "12px",
                      }}
                    >
                      {sig.strength}
                    </span>
                  </td>

                  {/* GPS */}
                  <td style={tdStyle(isSelected)}>
                    <span
                      style={{
                        color: theme.colors.textSecondary,
                        fontFamily: "monospace",
                        fontSize: "12px",
                      }}
                    >
                      {sig.gpsCoordinates}
                    </span>
                  </td>
                </tr>
              );
            })
          )}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

export default memo(DetectedSignalsTable);
