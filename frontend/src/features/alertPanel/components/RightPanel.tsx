import { useContext, useEffect, useMemo, useState } from "react";
import { ThemeContext } from "../../../context/ThemeContext";

/* ================= TYPES ================= */

type AlertStatus = "NEW" | "ACKNOWLEDGED" | "IN_PROGRESS" | "RESOLVED" | "CLOSED";

type ActivityItem = {
  id: number;
  time: string;
  text: string;
};

type EscalationItem = {
  level: string;
  role: string;
  status: string;
  color: string;
};

/* ================= MOCK API LAYER ================= */
/* Later only replace these functions with real API calls */

const workflowApi = {
  async triggerEvent(event: string, payload?: any) {
    console.log("API READY → trigger workflow event:", event, payload);

    // later:
    // return fetch(`/api/workflow/${payload.instanceId}/event`, {
    //   method: "POST",
    //   headers: { "Content-Type": "application/json" },
    //   body: JSON.stringify({ event, payload }),
    // });

    return Promise.resolve({ success: true });
  },

  async updateAssignment(operator: string) {
    console.log("API READY → update assignment:", operator);
    return Promise.resolve({ success: true });
  },

  async forwardAlert(target: string) {
    console.log("API READY → forward alert:", target);
    return Promise.resolve({ success: true });
  },
};

/* ================= MAIN COMPONENT ================= */

export default function RightPanel() {
  const theme = useContext(ThemeContext);
  const isDark = theme?.mode !== "light";

  const [status, setStatus] = useState<AlertStatus>("NEW");
  const [assignedTo, setAssignedTo] = useState("Operator 1");
  const [showHistory, setShowHistory] = useState(false);
  const [l2Timer, setL2Timer] = useState(92);
  const [l3Timer, setL3Timer] = useState(272);

  const [activity, setActivity] = useState<ActivityItem[]>([
    { id: 1, time: "14:32:10", text: "Alert created by System" },
    { id: 2, time: "14:32:15", text: "Assigned to Operator 1" },
  ]);

  useEffect(() => {
    const interval = setInterval(() => {
      setL2Timer((prev) => Math.max(prev - 1, 0));
      setL3Timer((prev) => Math.max(prev - 1, 0));
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  const progress = useMemo(() => {
    const map: Record<AlertStatus, number> = {
      NEW: 0,
      ACKNOWLEDGED: 25,
      IN_PROGRESS: 50,
      RESOLVED: 80,
      CLOSED: 100,
    };

    return map[status];
  }, [status]);

  const escalation: EscalationItem[] = useMemo(() => {
    return [
      {
        level: "L1",
        role: "Operator (Current)",
        status: status === "CLOSED" ? "DONE" : "ACTIVE",
        color: "#22c55e",
      },
      {
        level: "L2",
        role: "Supervisor",
        status: status === "IN_PROGRESS" || status === "RESOLVED" || status === "CLOSED"
          ? "STANDBY"
          : `in ${formatTimer(l2Timer)}`,
        color: "#f59e0b",
      },
      {
        level: "L3",
        role: "Admin",
        status: status === "RESOLVED" || status === "CLOSED"
          ? "STANDBY"
          : `in ${formatTimer(l3Timer)}`,
        color: "#ef4444",
      },
    ];
  }, [status, l2Timer, l3Timer]);

  const addActivity = (text: string) => {
    setActivity((prev) => [
      ...prev,
      {
        id: Date.now(),
        time: new Date().toLocaleTimeString("en-IN", {
          hour12: false,
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        }),
        text,
      },
    ]);
  };

  const handleStatusAction = async (nextStatus: AlertStatus, event: string) => {
    await workflowApi.triggerEvent(event, {
      currentStatus: status,
      nextStatus,
      assignedTo,
    });

    setStatus(nextStatus);

    const messageMap: Record<AlertStatus, string> = {
      NEW: "Alert moved to NEW",
      ACKNOWLEDGED: `Alert acknowledged by ${assignedTo}`,
      IN_PROGRESS: `Alert handling started by ${assignedTo}`,
      RESOLVED: `Alert resolved by ${assignedTo}`,
      CLOSED: `Alert closed by ${assignedTo}`,
    };

    addActivity(messageMap[nextStatus]);
  };

  const handleReassign = async () => {
    const nextOperator =
      assignedTo === "Operator 1" ? "Operator 2" : "Operator 1";

    await workflowApi.updateAssignment(nextOperator);
    setAssignedTo(nextOperator);
    addActivity(`Alert reassigned to ${nextOperator}`);
  };

  const handleForward = async () => {
    await workflowApi.forwardAlert("Supervisor");
    addActivity("Alert forwarded to Supervisor");
  };

  const disabled = {
    acknowledge: status !== "NEW",
    start: status !== "ACKNOWLEDGED",
    resolve: status !== "IN_PROGRESS",
    close: status !== "RESOLVED",
  };

  const visibleActivity = showHistory ? activity : activity.slice(-4);

  return (
    <aside style={rightPanelShell(isDark)}>
      <div style={rightPanelScroll}>
        {/* ================= CURRENT STATUS ================= */}
        <CyberCard>
          <Header title="WORKFLOW STATUS" />

          <div style={statusHeader}>
            <div>
              <div style={muted}>Current State</div>
              <div style={statusTitle(status)}>{status.replace("_", " ")}</div>
            </div>

            <div style={progressText}>{progress}%</div>
          </div>

          <div style={progressTrack}>
            <div style={progressFill(progress)} />
          </div>
        </CyberCard>

        {/* ================= STATUS CONTROLS ================= */}
        <CyberCard>
          <Header title="STATUS CONTROLS" />

          <div style={controlGrid}>
            <button
              disabled={disabled.acknowledge}
              style={controlBtn("green", disabled.acknowledge)}
              onClick={() => handleStatusAction("ACKNOWLEDGED", "acknowledge")}
            >
              ✓ ACKNOWLEDGE
            </button>

            <button
              disabled={disabled.start}
              style={controlBtn("blue", disabled.start)}
              onClick={() => handleStatusAction("IN_PROGRESS", "start")}
            >
              ▶ START / IN PROGRESS
            </button>

            <button
              disabled={disabled.resolve}
              style={controlBtn("orange", disabled.resolve)}
              onClick={() => handleStatusAction("RESOLVED", "resolve")}
            >
              ⚑ RESOLVE
            </button>

            <button
              disabled={disabled.close}
              style={controlBtn("red", disabled.close)}
              onClick={() => handleStatusAction("CLOSED", "close")}
            >
              🔒 CLOSE ALERT
            </button>
          </div>
        </CyberCard>

        {/* ================= ASSIGNMENT ================= */}
        <CyberCard>
          <Header title="ASSIGNMENT" />

          <div style={assignTop}>
            <div>
              <div style={muted}>Assigned To</div>
              <div style={mainText}>{assignedTo}</div>
            </div>

            <div style={onlineBadge}>ONLINE</div>
            <div style={userIcon}>👤</div>
          </div>

          <div style={actionRow}>
            <button
              style={secondaryBtn}
              disabled={status === "CLOSED"}
              onClick={handleReassign}
            >
              ♙ REASSIGN
            </button>

            <button
              style={secondaryBtn}
              disabled={status === "CLOSED"}
              onClick={handleForward}
            >
              ↗ FORWARD
            </button>
          </div>
        </CyberCard>

        {/* ================= ESCALATION MATRIX ================= */}
        <CyberCard>
          <Header title="ESCALATION MATRIX" />

          {escalation.map((item) => (
            <EscalationRow
              key={item.level}
              level={item.level}
              role={item.role}
              status={item.status}
              color={item.color}
            />
          ))}

          <div style={infoText}>ⓘ Escalates if no action in the defined time.</div>
        </CyberCard>

        {/* ================= ACTIVITY LOG ================= */}
        <CyberCard>
          <Header title="ACTIVITY LOG" />

          {visibleActivity.map((item) => (
            <Timeline key={item.id} time={item.time} text={item.text} />
          ))}

          <button
            style={historyBtn}
            onClick={() => setShowHistory((prev) => !prev)}
          >
            {showHistory ? "COLLAPSE HISTORY" : "☷ VIEW FULL HISTORY"}
          </button>
        </CyberCard>
      </div>
    </aside>
  );
}

/* ================= COMPONENTS ================= */

function CyberCard({ children }: { children: React.ReactNode }) {
  return <div style={card}>{children}</div>;
}

function Header({ title }: { title: string }) {
  return (
    <div style={header}>
      <div style={headerGlow} />
      <span>{title}</span>
    </div>
  );
}

function EscalationRow({
  level,
  role,
  status,
  color,
}: {
  level: string;
  role: string;
  status: string;
  color: string;
}) {
  return (
    <div style={escalationRow}>
      <div style={levelBox}>{level}</div>

      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={mainText}>{role}</div>
      </div>

      <div style={statusBadge(color)}>{status}</div>
    </div>
  );
}

function Timeline({ time, text }: { time: string; text: string }) {
  return (
    <div style={timelineRow}>
      <div style={timelineLine} />
      <div style={timelineDot} />

      <div style={timelineContent}>
        <span style={timelineTime}>{time}</span>
        <span style={timelineText}>{text}</span>
      </div>
    </div>
  );
}

function formatTimer(seconds: number) {
  const min = Math.floor(seconds / 60);
  const sec = seconds % 60;
  return `${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

/* ================= STYLES ================= */

const rightPanelShell = (dark: boolean) => ({
  width: "100%",
  minWidth: 320,
  maxWidth: 380,
  height: "100%",
  minHeight: 0,
  display: "flex",
  flexDirection: "column" as const,
  overflow: "hidden",
  background: dark ? "#020617" : "#f8fafc",
  boxSizing: "border-box" as const,
});

const rightPanelScroll = {
  flex: 1,
  minHeight: 0,
  overflowY: "auto" as const,
  overflowX: "hidden" as const,
  display: "flex",
  flexDirection: "column" as const,
  gap: 14,
  padding: "0 8px 8px 0",
  boxSizing: "border-box" as const,
};

const card = {
  width: "100%",
  boxSizing: "border-box" as const,
  background:
    "linear-gradient(180deg, rgba(2,12,27,0.98), rgba(3,18,36,0.96))",
  border: "1px solid rgba(14,165,233,0.25)",
  borderRadius: 10,
  padding: 14,
  boxShadow: "0 0 24px rgba(14,165,233,0.08)",
};

const header = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  color: "#00c8ff",
  fontSize: 13,
  fontWeight: 800,
  letterSpacing: "1px",
  marginBottom: 14,
  whiteSpace: "nowrap" as const,
};

const headerGlow = {
  width: 4,
  height: 16,
  background: "#38bdf8",
  boxShadow: "0 0 12px #38bdf8",
};

const statusHeader = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  marginBottom: 10,
};

const statusTitle = (status: AlertStatus) => {
  const colorMap: Record<AlertStatus, string> = {
    NEW: "#ef4444",
    ACKNOWLEDGED: "#f59e0b",
    IN_PROGRESS: "#38bdf8",
    RESOLVED: "#22c55e",
    CLOSED: "#94a3b8",
  };

  return {
    color: colorMap[status],
    fontSize: 17,
    fontWeight: 900,
    marginTop: 4,
  };
};

const progressText = {
  color: "#38bdf8",
  fontSize: 18,
  fontWeight: 900,
};

const progressTrack = {
  height: 7,
  borderRadius: 20,
  background: "rgba(148,163,184,0.18)",
  overflow: "hidden",
};

const progressFill = (value: number) => ({
  width: `${value}%`,
  height: "100%",
  borderRadius: 20,
  background: "linear-gradient(90deg, #0284c7, #38bdf8)",
  transition: "width 0.3s ease",
});

const controlGrid = {
  display: "grid",
  gridTemplateColumns: "1fr 1fr",
  gap: 10,
};

const controlBtn = (
  type: "green" | "blue" | "orange" | "red",
  disabled: boolean
) => {
  const colors = {
    green: {
      bg: "linear-gradient(135deg, rgba(22,163,74,0.85), rgba(21,128,61,0.75))",
      border: "#22c55e",
      color: "#dcfce7",
    },
    blue: {
      bg: "linear-gradient(135deg, rgba(2,132,199,0.85), rgba(30,64,175,0.75))",
      border: "#0284c7",
      color: "#e0f2fe",
    },
    orange: {
      bg: "linear-gradient(135deg, rgba(217,119,6,0.85), rgba(146,64,14,0.75))",
      border: "#f59e0b",
      color: "#fff7ed",
    },
    red: {
      bg: "linear-gradient(135deg, rgba(185,28,28,0.85), rgba(127,29,29,0.75))",
      border: "#ef4444",
      color: "#fee2e2",
    },
  };

  return {
    width: "100%",
    minHeight: 48,
    borderRadius: 7,
    border: `1px solid ${colors[type].border}`,
    background: disabled ? "rgba(15,23,42,0.55)" : colors[type].bg,
    color: disabled ? "#64748b" : colors[type].color,
    fontSize: 11,
    fontWeight: 800,
    cursor: disabled ? "not-allowed" : "pointer",
    whiteSpace: "normal" as const,
    lineHeight: 1.2,
    padding: "8px 6px",
    boxSizing: "border-box" as const,
    opacity: disabled ? 0.55 : 1,
  };
};

const assignTop = {
  display: "grid",
  gridTemplateColumns: "1fr auto auto",
  alignItems: "center",
  gap: 12,
  marginBottom: 14,
};

const muted = {
  color: "#94a3b8",
  fontSize: 11,
};

const mainText = {
  color: "#e5eefc",
  fontSize: 13,
  fontWeight: 700,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap" as const,
};

const onlineBadge = {
  color: "#22c55e",
  background: "rgba(34,197,94,0.15)",
  border: "1px solid rgba(34,197,94,0.25)",
  borderRadius: 6,
  padding: "4px 10px",
  fontSize: 11,
  fontWeight: 800,
  whiteSpace: "nowrap" as const,
};

const userIcon = {
  width: 36,
  height: 36,
  borderRadius: "50%",
  border: "1px solid rgba(14,165,233,0.45)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
};

const actionRow = {
  display: "grid",
  gridTemplateColumns: "1fr 1fr",
  gap: 10,
};

const secondaryBtn = {
  width: "100%",
  height: 40,
  borderRadius: 6,
  border: "1px solid rgba(148,163,184,0.25)",
  background: "rgba(15,23,42,0.75)",
  color: "#cbd5e1",
  fontSize: 12,
  fontWeight: 800,
  cursor: "pointer",
};

const escalationRow = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  padding: "10px 0",
  borderBottom: "1px solid rgba(148,163,184,0.12)",
};

const levelBox = {
  width: 28,
  height: 28,
  borderRadius: 5,
  background: "rgba(14,165,233,0.16)",
  color: "#38bdf8",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: 12,
  fontWeight: 900,
  flexShrink: 0,
};

const statusBadge = (color: string) => ({
  color,
  background: `${color}22`,
  border: `1px solid ${color}33`,
  borderRadius: 6,
  padding: "4px 10px",
  fontSize: 11,
  fontWeight: 800,
  whiteSpace: "nowrap" as const,
  flexShrink: 0,
});

const infoText = {
  marginTop: 10,
  color: "#94a3b8",
  fontSize: 11,
  lineHeight: 1.4,
};

const timelineRow = {
  display: "grid",
  gridTemplateColumns: "14px 1fr",
  gap: 10,
  position: "relative" as const,
  paddingBottom: 14,
};

const timelineLine = {
  position: "absolute" as const,
  left: 3,
  top: 10,
  bottom: -4,
  width: 2,
  background: "rgba(56,189,248,0.35)",
};

const timelineDot = {
  width: 8,
  height: 8,
  borderRadius: "50%",
  background: "#38bdf8",
  boxShadow: "0 0 10px #38bdf8",
  marginTop: 4,
  position: "relative" as const,
  zIndex: 1,
};

const timelineContent = {
  display: "grid",
  gridTemplateColumns: "62px 1fr",
  gap: 8,
  alignItems: "start",
  minWidth: 0,
};

const timelineTime = {
  color: "#94a3b8",
  fontSize: 11,
  whiteSpace: "nowrap" as const,
};

const timelineText = {
  color: "#cbd5e1",
  fontSize: 12,
  lineHeight: 1.35,
};

const historyBtn = {
  width: "100%",
  height: 40,
  borderRadius: 6,
  border: "1px solid rgba(148,163,184,0.25)",
  background: "rgba(15,23,42,0.75)",
  color: "#cbd5e1",
  fontSize: 12,
  fontWeight: 800,
  cursor: "pointer",
  marginTop: 8,
};
