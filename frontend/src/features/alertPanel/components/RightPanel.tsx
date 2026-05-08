import { useContext, useEffect, useMemo, useState } from "react";
import { ThemeContext } from "../../../context/ThemeContext";
import { Alert } from "../types/alert.types";
import { acknowledgeAlert, resolveAlert, getSopByAlert } from "../services/alertApi";
import { getAlerts } from "../services/alertService";
import { useAlertStore } from "../store/alertStore";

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

type RightPanelProps = {
  selectedAlert: Alert | null;
};

function normalizeStatus(status?: string): AlertStatus {
  const s = status?.toUpperCase().replace("-", "_");

  if (s === "ACKNOWLEDGED") return "ACKNOWLEDGED";
  if (s === "IN_PROGRESS") return "IN_PROGRESS";
  if (s === "RESOLVED") return "RESOLVED";
  if (s === "CLOSED") return "CLOSED";

  return "NEW";
}

function getUI(isDark: boolean) {
  return {
    isDark,
    bg: isDark ? "#020617" : "#f8fafc",
    cardBg: isDark
      ? "linear-gradient(180deg, rgba(2,12,27,0.98), rgba(3,18,36,0.96))"
      : "linear-gradient(180deg, #ffffff, #f1f5f9)",
    text: isDark ? "#e5eefc" : "#0f172a",
    textSoft: isDark ? "#cbd5e1" : "#334155",
    muted: isDark ? "#94a3b8" : "#475569",
    border: isDark ? "rgba(14,165,233,0.25)" : "rgba(14,165,233,0.28)",
    borderSoft: isDark ? "rgba(148,163,184,0.12)" : "rgba(15,23,42,0.12)",
    accent: isDark ? "#38bdf8" : "#0284c7",
    secondaryBg: isDark ? "rgba(15,23,42,0.75)" : "#ffffff",
    disabledBg: isDark ? "rgba(15,23,42,0.55)" : "#e2e8f0",
    disabledText: isDark ? "#64748b" : "#94a3b8",
    shadow: isDark
      ? "0 0 24px rgba(14,165,233,0.08)"
      : "0 8px 24px rgba(15,23,42,0.08)",
  };
}

export default function RightPanel({ selectedAlert }: RightPanelProps) {
  const theme = useContext(ThemeContext);
  const isDark = theme?.mode !== "light";
  const ui = getUI(isDark);

  const setAlerts = useAlertStore((s) => s.setAlerts);

  const [status, setStatus] = useState<AlertStatus>("NEW");
  const [assignedTo, setAssignedTo] = useState("Operator 1");
  const [showHistory, setShowHistory] = useState(false);
  const [l2Timer, setL2Timer] = useState(92);
  const [l3Timer, setL3Timer] = useState(272);
  const [isActionLoading, setIsActionLoading] = useState(false);

  const [activity, setActivity] = useState<ActivityItem[]>([
    { id: 1, time: getCurrentTime(), text: "Waiting for alert selection" },
  ]);

  useEffect(() => {
    if (!selectedAlert) {
      setStatus("NEW");
      setActivity([
        { id: 1, time: getCurrentTime(), text: "Waiting for alert selection" },
      ]);
      return;
    }

    const nextStatus = normalizeStatus(selectedAlert.status);
    setStatus(nextStatus);
    setAssignedTo(selectedAlert.assignedTo || "Operator 1");
    setActivity([
      {
        id: Date.now(),
        time: getCurrentTime(),
        text: `Selected alert: ${selectedAlert.title}`,
      },
    ]);
  }, [selectedAlert?.id, selectedAlert?.status]);

  useEffect(() => {
    const interval = setInterval(() => {
      setL2Timer((prev) => Math.max(prev - 1, 0));
      setL3Timer((prev) => Math.max(prev - 1, 0));
    }, 1000);

    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (!selectedAlert?.id) return;

    syncWorkflowFromBackend();

    const interval = setInterval(() => {
      syncWorkflowFromBackend();
    }, 2000);

    return () => clearInterval(interval);
  }, [selectedAlert?.id, selectedAlert?.status]);

//     useEffect(() => {
//   if (!selectedAlert?.id) return;
 
//   syncWorkflowFromBackend();
 
//   const interval = setInterval(() => {
//     syncWorkflowFromBackend();
//   }, 2000);
 
//   return () => clearInterval(interval);
// }, [selectedAlert?.id, selectedAlert?.status]);


  const progress = useMemo(() => {
    const map: Record<AlertStatus, number> = {
      NEW: 0,
      ACKNOWLEDGED: 35,
      IN_PROGRESS: 60,
      RESOLVED: 100,
      CLOSED: 100,
    };

    return map[status];
  }, [status]);

  const escalation: EscalationItem[] = useMemo(() => {
    return [
      {
        level: "L1",
        role: "Operator",
        status: status === "CLOSED" || status === "RESOLVED" ? "DONE" : "ACTIVE",
        color: "#22c55e",
      },
      {
        level: "L2",
        role: "Supervisor",
        status:
          status === "RESOLVED" || status === "CLOSED"
            ? "STANDBY"
            : `in ${formatTimer(l2Timer)}`,
        color: "#f59e0b",
      },
      {
        level: "L3",
        role: "Admin",
        status:
          status === "RESOLVED" || status === "CLOSED"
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
        time: getCurrentTime(),
        text,
      },
    ]);
  };

  // const syncWorkflowFromBackend = async () => {
  //   if (!selectedAlert?.id) return;

  //   try {
  //     const sop = await getSopByAlert(selectedAlert.id);

  //     if (sop?.status === "IN_PROGRESS") {
  //       setStatus("IN_PROGRESS");
  //       return;
  //     }

  //     if (sop?.status === "COMPLETED") {
  //       setStatus("RESOLVED");
  //       return;
  //     }

  //     setStatus(normalizeStatus(selectedAlert.status));
  //   } catch {
  //     setStatus(normalizeStatus(selectedAlert.status));
  //   }
  // };


  const syncWorkflowFromBackend = async () => {
  if (!selectedAlert?.id) return;
 
  try {
    const sop = await getSopByAlert(selectedAlert.id);
 
    if (sop?.status === "IN_PROGRESS") {
      setStatus("IN_PROGRESS");
      return;
    }
 
    if (sop?.status === "COMPLETED") {
      setStatus("RESOLVED");
      return;
    }
 
    setStatus(normalizeStatus(selectedAlert.status));
  } catch {
    setStatus(normalizeStatus(selectedAlert.status));
  }
};


  const refreshAlerts = async () => {
    const updatedAlerts = await getAlerts();
    setAlerts(updatedAlerts);
  };

const handleAcknowledge = async () => {
  if (!selectedAlert?.id) {
    window.alert("Please select an alert first");
    return;
  }
 
  try {
    setIsActionLoading(true);

 
    await acknowledgeAlert(selectedAlert.id);

 
    setStatus("ACKNOWLEDGED");
 
    addActivity(`Alert acknowledged by ${assignedTo}`);

 
    await refreshAlerts();
      await syncWorkflowFromBackend();
 
    // ✅ sync latest workflow state from backend
    await syncWorkflowFromBackend();
 
  } catch (error) {
    console.error("Acknowledge failed:", error);
 
    window.alert("Failed to acknowledge alert");
  } finally {
    setIsActionLoading(false);
  }
};
 
const handleResolve = async () => {
  if (!selectedAlert?.id) {
    window.alert("Please select an alert first");
    return;
  }
 
  try {
    setIsActionLoading(true);

 
    await resolveAlert(selectedAlert.id);

 
    setStatus("RESOLVED");
 
    addActivity(`Alert resolved by ${assignedTo}`);

 
    await refreshAlerts();
      await syncWorkflowFromBackend();
 
    // ✅ sync latest workflow state from backend
    await syncWorkflowFromBackend();
 
  } catch (error) {
    console.error("Resolve failed:", error);
 
    window.alert("Failed to resolve alert");
  } finally {
    setIsActionLoading(false);
  }
};

  const handleStart = () => {
    setStatus("IN_PROGRESS");
    addActivity(`Alert handling started by ${assignedTo}`);


    
  };

  const handleClose = () => {
    setStatus("CLOSED");
    addActivity(`Alert closed by ${assignedTo}`);
  };

  const handleReassign = () => {
    const nextOperator = assignedTo === "Operator 1" ? "Operator 2" : "Operator 1";
    setAssignedTo(nextOperator);
    addActivity(`Alert reassigned to ${nextOperator}`);
  };

  const handleForward = () => {
    addActivity("Alert forwarded to Supervisor");
  };

  const disabled = {
    acknowledge: !selectedAlert || status !== "NEW" || isActionLoading,
    start: !selectedAlert || status !== "ACKNOWLEDGED" || isActionLoading,
    resolve: !selectedAlert || status !== "IN_PROGRESS" || isActionLoading,
    close: !selectedAlert || status !== "RESOLVED" || isActionLoading,
  };

  const visibleActivity = showHistory ? activity : activity.slice(-4);

  return (
    <aside style={rightPanelShell(ui)}>
      <div style={rightPanelScroll}>
        <CyberCard ui={ui}>
          <Header title="WORKFLOW STATUS" ui={ui} />

          <div style={statusHeader}>
            <div>
              <div style={muted(ui)}>Current State</div>
              <div style={statusTitle(status)}>{status.replace("_", " ")}</div>
            </div>

            <div style={progressText(ui)}>{progress}%</div>
          </div>

          <div style={progressTrack}>
            <div style={progressFill(progress)} />
          </div>
        </CyberCard>

        <CyberCard ui={ui}>
          <Header title="STATUS CONTROLS" ui={ui} />

          <div style={controlGrid}>
            <button
              disabled={disabled.acknowledge}
              style={controlBtn("green", disabled.acknowledge, ui)}
              onClick={handleAcknowledge}
            >
              ✓ ACKNOWLEDGE
            </button>

            <button
              disabled={disabled.start}
              style={controlBtn("blue", disabled.start, ui)}
              onClick={handleStart}
            >
              ▶ START / IN PROGRESS
            </button>

            <button
              disabled={disabled.resolve}
              style={controlBtn("orange", disabled.resolve, ui)}
              onClick={handleResolve}
            >
              ⚑ RESOLVE
            </button>

            <button
              disabled={disabled.close}
              style={controlBtn("red", disabled.close, ui)}
              onClick={handleClose}
            >
              🔒 CLOSE ALERT
            </button>
          </div>
        </CyberCard>

        <CyberCard ui={ui}>
          <Header title="ASSIGNMENT" ui={ui} />

          <div style={assignTop}>
            <div>
              <div style={muted(ui)}>Assigned To</div>
              <div style={mainText(ui)}>{assignedTo}</div>
            </div>

            <div style={onlineBadge}>ONLINE</div>
            <div style={userIcon(ui)}>👤</div>
          </div>

          <div style={actionRow}>
            <button
              style={secondaryBtn(ui)}
              disabled={!selectedAlert || status === "CLOSED"}
              onClick={handleReassign}
            >
              ♙ REASSIGN
            </button>

            <button
              style={secondaryBtn(ui)}
              disabled={!selectedAlert || status === "CLOSED"}
              onClick={handleForward}
            >
              ↗ FORWARD
            </button>
          </div>
        </CyberCard>

        <CyberCard ui={ui}>
          <Header title="ESCALATION MATRIX" ui={ui} />

          {escalation.map((item) => (
            <EscalationRow
              key={item.level}
              level={item.level}
              role={item.role}
              status={item.status}
              color={item.color}
              ui={ui}
            />
          ))}

          <div style={infoText(ui)}>
            ⓘ Escalates if no action in the defined time.
          </div>
        </CyberCard>

        <CyberCard ui={ui}>
          <Header title="ACTIVITY LOG" ui={ui} />

          {visibleActivity.map((item) => (
            <Timeline key={item.id} time={item.time} text={item.text} ui={ui} />
          ))}

          <button
            style={historyBtn(ui)}
            onClick={() => setShowHistory((prev) => !prev)}
          >
            {showHistory ? "COLLAPSE HISTORY" : "☷ VIEW FULL HISTORY"}
          </button>
        </CyberCard>
      </div>
    </aside>
  );
}

function CyberCard({
  children,
  ui,
}: {
  children: React.ReactNode;
  ui: ReturnType<typeof getUI>;
}) {
  return <div style={card(ui)}>{children}</div>;
}

function Header({
  title,
  ui,
}: {
  title: string;
  ui: ReturnType<typeof getUI>;
}) {
  return (
    <div style={header(ui)}>
      <div style={headerGlow(ui)} />
      <span>{title}</span>
    </div>
  );
}

function EscalationRow({
  level,
  role,
  status,
  color,
  ui,
}: {
  level: string;
  role: string;
  status: string;
  color: string;
  ui: ReturnType<typeof getUI>;
}) {
  return (
    <div style={escalationRow(ui)}>
      <div style={levelBox(ui)}>{level}</div>

      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={mainText(ui)}>{role}</div>
      </div>

      <div style={statusBadge(color)}>{status}</div>
    </div>
  );
}

function Timeline({
  time,
  text,
  ui,
}: {
  time: string;
  text: string;
  ui: ReturnType<typeof getUI>;
}) {
  return (
    <div style={timelineRow}>
      <div style={timelineLine(ui)} />
      <div style={timelineDot(ui)} />

      <div style={timelineContent}>
        <span style={timelineTime(ui)}>{time}</span>
        <span style={timelineText(ui)}>{text}</span>
      </div>
    </div>
  );
}

function getCurrentTime() {
  return new Date().toLocaleTimeString("en-IN", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatTimer(seconds: number) {
  const min = Math.floor(seconds / 60);
  const sec = seconds % 60;
  return `${String(min).padStart(2, "0")}:${String(sec).padStart(2, "0")}`;
}

/* ================= STYLES ================= */

const rightPanelShell = (ui: ReturnType<typeof getUI>) => ({
  width: "100%",
  minWidth: 320,
  maxWidth: 380,
  height: "100%",
  minHeight: 0,
  display: "flex",
  flexDirection: "column" as const,
  overflow: "hidden",
  background: ui.bg,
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

const card = (ui: ReturnType<typeof getUI>) => ({
  width: "100%",
  boxSizing: "border-box" as const,
  background: ui.cardBg,
  border: `1px solid ${ui.border}`,
  borderRadius: 10,
  padding: 14,
  boxShadow: ui.shadow,
});

const header = (ui: ReturnType<typeof getUI>) => ({
  display: "flex",
  alignItems: "center",
  gap: 10,
  color: ui.accent,
  fontSize: 13,
  fontWeight: 800,
  letterSpacing: "1px",
  marginBottom: 14,
  whiteSpace: "nowrap" as const,
});

const headerGlow = (ui: ReturnType<typeof getUI>) => ({
  width: 4,
  height: 16,
  background: ui.accent,
  boxShadow: `0 0 12px ${ui.accent}`,
});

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

const progressText = (ui: ReturnType<typeof getUI>) => ({
  color: ui.accent,
  fontSize: 18,
  fontWeight: 900,
});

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
  disabled: boolean,
  ui: ReturnType<typeof getUI>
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
    border: `1px solid ${disabled ? ui.borderSoft : colors[type].border}`,
    background: disabled ? ui.disabledBg : colors[type].bg,
    color: disabled ? ui.disabledText : colors[type].color,
    fontSize: 11,
    fontWeight: 800,
    cursor: disabled ? "not-allowed" : "pointer",
    whiteSpace: "normal" as const,
    lineHeight: 1.2,
    padding: "8px 6px",
    boxSizing: "border-box" as const,
    opacity: disabled ? 0.7 : 1,
  };
};

const assignTop = {
  display: "grid",
  gridTemplateColumns: "1fr auto auto",
  alignItems: "center",
  gap: 12,
  marginBottom: 14,
};

const muted = (ui: ReturnType<typeof getUI>) => ({
  color: ui.muted,
  fontSize: 11,
});

const mainText = (ui: ReturnType<typeof getUI>) => ({
  color: ui.text,
  fontSize: 13,
  fontWeight: 700,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap" as const,
});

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

const userIcon = (ui: ReturnType<typeof getUI>) => ({
  width: 36,
  height: 36,
  borderRadius: "50%",
  border: `1px solid ${ui.border}`,
  color: ui.text,
  background: ui.isDark ? "transparent" : "#ffffff",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  flexShrink: 0,
});

const actionRow = {
  display: "grid",
  gridTemplateColumns: "1fr 1fr",
  gap: 10,
};

const secondaryBtn = (ui: ReturnType<typeof getUI>) => ({
  width: "100%",
  height: 40,
  borderRadius: 6,
  border: `1px solid ${ui.borderSoft}`,
  background: ui.secondaryBg,
  color: ui.textSoft,
  fontSize: 12,
  fontWeight: 800,
  cursor: "pointer",
});

const escalationRow = (ui: ReturnType<typeof getUI>) => ({
  display: "flex",
  alignItems: "center",
  gap: 10,
  padding: "10px 0",
  borderBottom: `1px solid ${ui.borderSoft}`,
});

const levelBox = (ui: ReturnType<typeof getUI>) => ({
  width: 28,
  height: 28,
  borderRadius: 5,
  background: "rgba(14,165,233,0.16)",
  color: ui.accent,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: 12,
  fontWeight: 900,
  flexShrink: 0,
});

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

const infoText = (ui: ReturnType<typeof getUI>) => ({
  marginTop: 10,
  color: ui.muted,
  fontSize: 11,
  lineHeight: 1.4,
});

const timelineRow = {
  display: "grid",
  gridTemplateColumns: "14px 1fr",
  gap: 10,
  position: "relative" as const,
  paddingBottom: 14,
};

const timelineLine = (ui: ReturnType<typeof getUI>) => ({
  position: "absolute" as const,
  left: 3,
  top: 10,
  bottom: -4,
  width: 2,
  background: ui.isDark ? "rgba(56,189,248,0.35)" : "rgba(2,132,199,0.28)",
});

const timelineDot = (ui: ReturnType<typeof getUI>) => ({
  width: 8,
  height: 8,
  borderRadius: "50%",
  background: ui.accent,
  boxShadow: `0 0 10px ${ui.accent}`,
  marginTop: 4,
  position: "relative" as const,
  zIndex: 1,
});

const timelineContent = {
  display: "grid",
  gridTemplateColumns: "62px 1fr",
  gap: 8,
  alignItems: "start",
  minWidth: 0,
};

const timelineTime = (ui: ReturnType<typeof getUI>) => ({
  color: ui.muted,
  fontSize: 11,
  whiteSpace: "nowrap" as const,
});

const timelineText = (ui: ReturnType<typeof getUI>) => ({
  color: ui.textSoft,
  fontSize: 12,
  lineHeight: 1.35,
});

const historyBtn = (ui: ReturnType<typeof getUI>) => ({
  width: "100%",
  height: 40,
  borderRadius: 6,
  border: `1px solid ${ui.borderSoft}`,
  background: ui.secondaryBg,
  color: ui.textSoft,
  fontSize: 12,
  fontWeight: 800,
  cursor: "pointer",
  marginTop: 8,
});