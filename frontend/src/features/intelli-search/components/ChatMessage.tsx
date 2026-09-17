import React, { useState } from "react";
import {
  Bot,
  User,
  AlertCircle,
  Database,
  ShieldAlert,
  Clock,
  Tag,
  Server,
  Radio,
  Cpu,
  Camera,
  List,
  Map,
  MapPin,
} from "lucide-react";

import {
  SourceInfo,
  AlertDetail,
  AssetDetail,
  GraphData,
} from "../services/intelliSearchApi";

import { useTheme } from "../../../context/ThemeContext";
import { IntelliAlertMap } from "./IntelliAlertMap";
import { IntelliAlertGraph } from "./IntelliAlertGraph";

export interface Message {
  id: string;
  sender: "user" | "ai";
  text: string;
  timestamp: string;

  sources?: SourceInfo[];

  isError?: boolean;

  alerts?: AlertDetail[];
  assets?: AssetDetail[];

  total_count?: number;
  total_alerts_count?: number;
  total_assets_count?: number;

  has_more?: boolean;

  is_map_only?: boolean;
  is_graph_only?: boolean;

  graph_data?: GraphData;

  offset?: number;
}

interface ChatMessageProps {
  message: Message;
}

export const ChatMessage: React.FC<ChatMessageProps> = ({ message }) => {
  const { mode } = useTheme();
  const isDark = mode === "dark";
  const isUser = message.sender === "user";

  const [viewMode, setViewMode] = useState<"list" | "map">(
    message.is_map_only ? "map" : "list",
  );

  /*
   * Normalize optional arrays once.
   *
   * This avoids TypeScript errors such as:
   * - message.alerts is possibly undefined
   * - Type 'AlertDetail[] | undefined' is not assignable to 'AlertDetail[]'
   */
  const alerts = message.alerts ?? [];
  const assets = message.assets ?? [];

  const isCameraList = Boolean(
    assets.length > 0 &&
      assets.every((a) =>
        (a.type || "").toUpperCase().includes("CAMERA"),
      ),
  );

  /*
   * Split message text into intro text and follow-up text
   * when structured cards are present.
   */
  let introText = message.text;
  let followUpText = "";

  const hasCards = assets.length > 0 || alerts.length > 0;

  if (hasCards && message.text) {
    const parts = message.text.split("\n\n");

    if (parts.length > 1) {
      const lastPart = parts[parts.length - 1].trim();

      if (
        lastPart.endsWith("?") ||
        lastPart.toLowerCase().startsWith("what") ||
        lastPart.toLowerCase().startsWith("would") ||
        lastPart.toLowerCase().startsWith("how")
      ) {
        introText = parts.slice(0, parts.length - 1).join("\n\n").trim();
        followUpText = lastPart;
      }
    }
  }

  /*
   * Fallback intro text if empty or conflicting with retrieved cards.
   */
  if (
    !introText ||
    !introText.trim() ||
    (hasCards && introText.includes("couldn't find matching data"))
  ) {
    if (isCameraList && assets.length > 0) {
      introText = `Found ${assets.length} camera(s) in the C2 platform database. Showing camera records below.`;
    } else if (assets.length > 0) {
      introText = `Found ${assets.length} matching asset(s) in the C2 platform database. Showing database records below.`;
    } else if (alerts.length > 0) {
      introText = `Found ${alerts.length} matching alert(s) in the C2 platform database. Showing database records below.`;
    } else {
      introText = message.text || "No records found matching your query.";
    }
  }

  const totalAssets = Math.max(
    assets.length,
    message.total_assets_count ??
      (message.total_count && message.total_count >= assets.length
        ? message.total_count
        : assets.length),
  );

  const totalAlerts = Math.max(
    alerts.length,
    message.total_alerts_count ??
      (message.total_count && message.total_count >= alerts.length
        ? message.total_count
        : alerts.length),
  );

  const graphHasData = Boolean(
    message.graph_data &&
      message.graph_data.data &&
      message.graph_data.data.length > 0,
  );

  const hasAlertOrGraphContent = alerts.length > 0 || graphHasData;

  return (
    <div
      style={{
        display: "flex",
        gap: 12,
        flexDirection: isUser ? "row-reverse" : "row",
        alignItems: "flex-start",
        marginBottom: 16,
      }}
    >
      {/* Avatar Icon */}
      <div
        style={{
          width: 36,
          height: 36,
          borderRadius: 10,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          flexShrink: 0,
          background: isUser
            ? "linear-gradient(135deg, #11c1ca 0%, #087d85 100%)"
            : message.isError
              ? "rgba(255, 77, 79, 0.15)"
              : isDark
                ? "linear-gradient(135deg, #1e293b 0%, #0f172a 100%)"
                : "linear-gradient(135deg, #e2e8f0 0%, #cbd5e1 100%)",
          color: isUser
            ? "#060c18"
            : message.isError
              ? "#ff4d4f"
              : "#11c1ca",
          border: isUser
            ? "none"
            : message.isError
              ? "1px solid rgba(255, 77, 79, 0.3)"
              : "1px solid rgba(17, 193, 202, 0.3)",
          boxShadow: isUser
            ? "0 0 10px rgba(17, 193, 202, 0.4)"
            : message.isError
              ? "0 0 10px rgba(255, 77, 79, 0.2)"
              : "0 0 10px rgba(17, 193, 202, 0.15)",
        }}
      >
        {isUser ? (
          <User size={18} />
        ) : message.isError ? (
          <AlertCircle size={18} />
        ) : (
          <Bot size={18} />
        )}
      </div>

      {/* Message Bubble Container */}
      <div
        style={{
          maxWidth: "80%",
          display: "flex",
          flexDirection: "column",
          alignItems: isUser ? "flex-end" : "flex-start",
        }}
      >
        {/* Header Name & Timestamp */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            fontSize: 11,
            color: "#64748b",
            marginBottom: 4,
            padding: "0 4px",
          }}
        >
          <span
            style={{
              fontWeight: 600,
              color: isUser
                ? "#11c1ca"
                : isDark
                  ? "#94a3b8"
                  : "#475569",
            }}
          >
            {isUser ? "Operator" : "INTELL-I AI"}
          </span>

          <span>•</span>

          <span>{message.timestamp}</span>
        </div>

        {/* Text Content Bubble */}
        <div
          style={{
            padding: "12px 16px",
            borderRadius: isUser
              ? "16px 4px 16px 16px"
              : "4px 16px 16px 16px",

            background: isUser
              ? isDark
                ? "linear-gradient(135deg, rgba(17,193,202,0.15) 0%, rgba(8,125,133,0.2) 100%)"
                : "linear-gradient(135deg, rgba(17,193,202,0.12) 0%, rgba(17,193,202,0.22) 100%)"
              : message.isError
                ? isDark
                  ? "rgba(255, 77, 79, 0.08)"
                  : "rgba(255, 77, 79, 0.06)"
                : isDark
                  ? "linear-gradient(180deg, rgba(15, 23, 42, 0.8) 0%, rgba(10, 16, 30, 0.9) 100%)"
                  : "linear-gradient(180deg, #ffffff 0%, #f8fafc 100%)",

            border: isUser
              ? "1px solid rgba(17, 193, 202, 0.35)"
              : message.isError
                ? "1px solid rgba(255, 77, 79, 0.3)"
                : isDark
                  ? "1px solid rgba(30, 41, 59, 0.8)"
                  : "1px solid rgba(226, 232, 240, 0.9)",

            color: message.isError
              ? isDark
                ? "#ff7875"
                : "#cf1322"
              : isDark
                ? "#e2e8f0"
                : "#0f172a",

            fontSize: 13,
            lineHeight: 1.6,
            letterSpacing: "0.2px",
            whiteSpace: "pre-wrap",

            boxShadow: isUser
              ? "0 4px 14px rgba(17, 193, 202, 0.1)"
              : isDark
                ? "0 4px 14px rgba(0, 0, 0, 0.3)"
                : "0 4px 14px rgba(0, 0, 0, 0.05)",

            width: "100%",
          }}
        >
          {introText && <div>{introText}</div>}

          {/* =========================================================
              STRUCTURED ASSET CARDS
             ========================================================= */}
          {assets.length > 0 && (
            <div
              style={{
                marginTop: 12,
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  color: "#11c1ca",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  letterSpacing: "0.5px",
                  paddingBottom: 4,
                  borderBottom: "1px solid rgba(17, 193, 202, 0.2)",
                }}
              >
                <span
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                  }}
                >
                  {isCameraList ? (
                    <Camera size={12} />
                  ) : (
                    <Server size={12} />
                  )}

                  <span>
                    {isCameraList
                      ? "C2 CAMERA RECORDS"
                      : "C2 ASSET RECORDS"}
                  </span>
                </span>

                <span>
                  Showing {assets.length} of {totalAssets}{" "}
                  {isCameraList
                    ? totalAssets === 1
                      ? "camera"
                      : "cameras"
                    : totalAssets === 1
                      ? "asset"
                      : "assets"}
                </span>
              </div>

              {assets.map((item, idx) => {
                const normalizedStatus = (
                  item.status || ""
                ).toUpperCase();

                const isActive =
                  normalizedStatus === "ACTIVE" ||
                  normalizedStatus === "ONLINE";

                const isDegraded = normalizedStatus === "DEGRADED";

                return (
                  <div
                    key={item.id || idx}
                    style={{
                      padding: "10px 14px",
                      borderRadius: 8,
                      background: isDark
                        ? "rgba(6, 12, 24, 0.7)"
                        : "#f1f5f9",
                      border: isDark
                        ? "1px solid rgba(17, 193, 202, 0.2)"
                        : "1px solid rgba(17, 193, 202, 0.25)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                      }}
                    >
                      <span
                        style={{
                          fontWeight: 700,
                          color: isDark ? "#f8fafc" : "#0f172a",
                          fontSize: 13,
                          display: "flex",
                          alignItems: "center",
                          gap: 6,
                        }}
                      >
                        <Radio
                          size={14}
                          style={{ color: "#11c1ca" }}
                        />

                        <span>
                          {item.name || `Asset ${idx + 1}`}
                        </span>
                      </span>

                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          padding: "2px 8px",
                          borderRadius: 4,
                          textTransform: "uppercase",

                          background: isActive
                            ? "rgba(16, 185, 129, 0.15)"
                            : isDegraded
                              ? "rgba(245, 158, 11, 0.15)"
                              : "rgba(239, 68, 68, 0.15)",

                          color: isActive
                            ? "#10b981"
                            : isDegraded
                              ? "#f59e0b"
                              : "#ef4444",

                          border: isActive
                            ? "1px solid rgba(16, 185, 129, 0.3)"
                            : isDegraded
                              ? "1px solid rgba(245, 158, 11, 0.3)"
                              : "1px solid rgba(239, 68, 68, 0.3)",
                        }}
                      >
                        {item.status || "UNKNOWN"}
                      </span>
                    </div>

                    <div
                      style={{
                        fontSize: 11,
                        color: "#64748b",
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 12,
                        marginTop: 2,
                      }}
                    >
                      <span
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 4,
                        }}
                      >
                        <Tag size={11} />

                        <span>
                          Type:{" "}
                          <strong
                            style={{
                              color: isDark
                                ? "#cbd5e1"
                                : "#1e293b",
                            }}
                          >
                            {item.type || "UNKNOWN"}
                          </strong>
                        </span>
                      </span>

                      {item.id && (
                        <span
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 4,
                          }}
                        >
                          <Cpu size={11} />

                          <span>
                            ID:{" "}
                            <strong
                              style={{
                                color: isDark
                                  ? "#cbd5e1"
                                  : "#1e293b",
                              }}
                            >
                              {item.id.slice(0, 8)}...
                            </strong>
                          </span>
                        </span>
                      )}

                      {item.ip_address && (
                        <span>
                          IP:{" "}
                          <strong
                            style={{
                              color: isDark
                                ? "#cbd5e1"
                                : "#1e293b",
                            }}
                          >
                            {item.ip_address}
                          </strong>
                        </span>
                      )}

                      {item.frequency && (
                        <span>
                          Freq:{" "}
                          <strong
                            style={{
                              color: isDark
                                ? "#cbd5e1"
                                : "#1e293b",
                            }}
                          >
                            {item.frequency} MHz
                          </strong>
                        </span>
                      )}

                      {item.signal_source && (
                        <span>
                          Source:{" "}
                          <strong
                            style={{
                              color: isDark
                                ? "#cbd5e1"
                                : "#1e293b",
                            }}
                          >
                            {item.signal_source}
                          </strong>
                        </span>
                      )}

                      {item.device_code && (
                        <span>
                          Code:{" "}
                          <strong
                            style={{
                              color: isDark
                                ? "#cbd5e1"
                                : "#1e293b",
                            }}
                          >
                            {item.device_code}
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* =========================================================
              ALERT / MAP / GRAPH CONTAINER
             ========================================================= */}
          {hasAlertOrGraphContent && (
            <div
              style={{
                marginTop: 12,
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              {/* GRAPH ONLY */}
              {message.is_graph_only && message.graph_data ? (
                <IntelliAlertGraph
                  graphData={message.graph_data}
                />
              ) : message.is_map_only ? (
                /*
                 * MAP ONLY
                 *
                 * alerts is now guaranteed to be AlertDetail[]
                 * because it was normalized above.
                 */
                <IntelliAlertMap
                  alerts={alerts}
                  totalInDb={
                    message.total_alerts_count ??
                    message.total_count
                  }
                />
              ) : (
                <>
                  {/* =================================================
                      ALERT HEADER
                     ================================================= */}
                  <div
                    style={{
                      fontSize: 11,
                      fontWeight: 700,
                      color: "#11c1ca",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      letterSpacing: "0.5px",
                      paddingBottom: 4,
                      borderBottom:
                        "1px solid rgba(17, 193, 202, 0.2)",
                    }}
                  >
                    <span
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 4,
                      }}
                    >
                      <ShieldAlert size={12} />

                      <span>C2 ALERT RECORDS</span>
                    </span>

                    <div
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 8,
                      }}
                    >
                      <span
                        style={{
                          fontWeight: 500,
                          color: isDark
                            ? "#94a3b8"
                            : "#64748b",
                        }}
                      >
                        Showing{" "}
                        {alerts.length > 0
                          ? `${(message.offset ?? 0) + 1}–${
                              (message.offset ?? 0) +
                              alerts.length
                            }`
                          : 0}{" "}
                        of {totalAlerts}{" "}
                        {totalAlerts === 1
                          ? "alert"
                          : "alerts"}
                      </span>

                      {/* LIST / MAP TOGGLE */}
                      <div
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 2,
                          background: isDark
                            ? "rgba(15, 23, 42, 0.8)"
                            : "#e2e8f0",
                          padding: 2,
                          borderRadius: 6,
                          border: isDark
                            ? "1px solid rgba(17, 193, 202, 0.25)"
                            : "1px solid rgba(17, 193, 202, 0.3)",
                        }}
                      >
                        <button
                          type="button"
                          onClick={() => setViewMode("list")}
                          style={{
                            padding: "2px 8px",
                            borderRadius: 4,
                            fontSize: 10,
                            fontWeight: 700,
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: 3,
                            background:
                              viewMode === "list"
                                ? "#11c1ca"
                                : "transparent",
                            color:
                              viewMode === "list"
                                ? "#ffffff"
                                : isDark
                                  ? "#94a3b8"
                                  : "#475569",
                            border: "none",
                            transition:
                              "all 0.15s ease",
                          }}
                        >
                          <List size={11} />
                          <span>List</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setViewMode("map")}
                          style={{
                            padding: "2px 8px",
                            borderRadius: 4,
                            fontSize: 10,
                            fontWeight: 700,
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: 3,
                            background:
                              viewMode === "map"
                                ? "#11c1ca"
                                : "transparent",
                            color:
                              viewMode === "map"
                                ? "#ffffff"
                                : isDark
                                  ? "#94a3b8"
                                  : "#475569",
                            border: "none",
                            transition:
                              "all 0.15s ease",
                          }}
                        >
                          <Map size={11} />
                          <span>Map</span>
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* =================================================
                      MAP VIEW
                     ================================================= */}
                  {viewMode === "map" ? (
                    <IntelliAlertMap
                      alerts={alerts}
                      totalInDb={
                        message.total_alerts_count ??
                        message.total_count
                      }
                    />
                  ) : (
                    /* =================================================
                       LIST VIEW
                       ================================================= */
                    alerts.map((item, idx) => {
                      const hasLocation =
                        typeof item.latitude === "number" &&
                        typeof item.longitude === "number" &&
                        !isNaN(item.latitude) &&
                        !isNaN(item.longitude);

                      const normalizedSeverity = (
                        item.severity || ""
                      ).toUpperCase();

                      const isCritical =
                        normalizedSeverity === "CRITICAL";

                      const isHigh =
                        normalizedSeverity === "HIGH";

                      return (
                        <div
                          key={item.id || idx}
                          style={{
                            padding: "8px 12px",
                            borderRadius: 8,
                            background: isDark
                              ? "rgba(6, 12, 24, 0.7)"
                              : "#f1f5f9",
                            border: isDark
                              ? "1px solid rgba(17, 193, 202, 0.2)"
                              : "1px solid rgba(17, 193, 202, 0.25)",
                            display: "flex",
                            flexDirection: "column",
                            gap: 4,
                          }}
                        >
                          {/* Alert title */}
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent:
                                "space-between",
                            }}
                          >
                            <span
                              style={{
                                fontWeight: 700,
                                color: isDark
                                  ? "#f8fafc"
                                  : "#0f172a",
                                fontSize: 12,
                              }}
                            >
                              {idx + 1}.{" "}
                              {item.alert_name ||
                                item.alert_type ||
                                "Alert"}
                            </span>

                            {/* Severity */}
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                padding: "1px 6px",
                                borderRadius: 4,
                                textTransform:
                                  "uppercase",

                                background: isCritical
                                  ? "rgba(255, 77, 79, 0.2)"
                                  : isHigh
                                    ? "rgba(250, 140, 22, 0.2)"
                                    : "rgba(17, 193, 202, 0.2)",

                                color: isCritical
                                  ? "#ff4d4f"
                                  : isHigh
                                    ? "#fa8c16"
                                    : "#11c1ca",

                                border: isCritical
                                  ? "1px solid rgba(255, 77, 79, 0.4)"
                                  : isHigh
                                    ? "1px solid rgba(250, 140, 22, 0.4)"
                                    : "1px solid rgba(17, 193, 202, 0.4)",
                              }}
                            >
                              {item.severity ||
                                "MEDIUM"}
                            </span>
                          </div>

                          {/* Description */}
                          {item.description && (
                            <div
                              style={{
                                fontSize: 11,
                                color: isDark
                                  ? "#94a3b8"
                                  : "#334155",
                                opacity: 0.9,
                              }}
                            >
                              {item.description}
                            </div>
                          )}

                          {/* Alert metadata */}
                          <div
                            style={{
                              fontSize: 10,
                              color: "#64748b",
                              display: "flex",
                              flexWrap: "wrap",
                              gap: 10,
                              marginTop: 2,
                            }}
                          >
                            <span
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 3,
                              }}
                            >
                              <Tag size={10} />

                              <span>
                                Type:{" "}
                                <strong
                                  style={{
                                    color: isDark
                                      ? "#cbd5e1"
                                      : "#1e293b",
                                  }}
                                >
                                  {item.alert_type}
                                </strong>
                              </span>
                            </span>

                            <span
                              style={{
                                display: "flex",
                                alignItems: "center",
                                gap: 3,
                              }}
                            >
                              <Clock size={10} />

                              <span>
                                Time:{" "}
                                <strong
                                  style={{
                                    color: isDark
                                      ? "#cbd5e1"
                                      : "#1e293b",
                                  }}
                                >
                                  {item.created_at}
                                </strong>
                              </span>
                            </span>

                            <span>
                              Status:{" "}
                              <strong
                                style={{
                                  color: isDark
                                    ? "#cbd5e1"
                                    : "#1e293b",
                                }}
                              >
                                {item.status || "NEW"}
                              </strong>
                            </span>

                            {/* Coordinates */}
                            {hasLocation ? (
                              <span
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 3,
                                  color: "#11c1ca",
                                }}
                              >
                                <MapPin size={10} />

                                <span>
                                  Coords:{" "}
                                  <strong>
                                    {item.latitude?.toFixed(
                                      4,
                                    )}
                                    ,{" "}
                                    {item.longitude?.toFixed(
                                      4,
                                    )}
                                  </strong>
                                </span>
                              </span>
                            ) : (
                              <span
                                style={{
                                  fontSize: 10,
                                  color: isDark
                                    ? "#64748b"
                                    : "#94a3b8",
                                  fontStyle: "italic",
                                }}
                              >
                                Location unavailable
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </>
              )}
            </div>
          )}

          {/* =========================================================
              FOLLOW-UP QUESTION
             ========================================================= */}
          {followUpText && (
            <div
              style={{
                marginTop: 12,
                fontSize: 13,
                lineHeight: 1.6,
                fontWeight: 500,
                color: isDark
                  ? "#e2e8f0"
                  : "#0f172a",
              }}
            >
              {followUpText}
            </div>
          )}
        </div>

        {/* =========================================================
            DATA SOURCES BADGES
           ========================================================= */}
        {message.sources && message.sources.length > 0 && (
          <div
            style={{
              display: "flex",
              flexWrap: "wrap",
              gap: 6,
              marginTop: 8,
              padding: "0 4px",
            }}
          >
            {message.sources.map((src, idx) => (
              <span
                key={idx}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 4,
                  fontSize: 10,
                  fontWeight: 600,
                  letterSpacing: "0.5px",
                  padding: "2px 8px",
                  borderRadius: 6,
                  background: isDark
                    ? "rgba(17, 193, 202, 0.08)"
                    : "rgba(17, 193, 202, 0.12)",
                  color: "#11c1ca",
                  border:
                    "1px solid rgba(17, 193, 202, 0.2)",
                  textTransform: "uppercase",
                }}
              >
                <Database size={10} />

                {src.count} {src.type}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};