import { useContext, useEffect, useMemo, useState } from "react";
import { ThemeContext } from "../../../context/ThemeContext";
import { Alert } from "../types/alert.types";
import { acknowledgeAlert, resolveAlert, getSopByAlert } from "../services/alertApi";
import { getAlerts } from "../services/alertService";
import { useAlertStore } from "../store/alertStore";

import { getUsers, UserRecord } from "../../../api/users";

import { assignAlert } from "../../../api/alerts";

// import { getSopByAlert } from "../services/alertApi";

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
  const [sopData, setSopData] = useState<any>(null);

  const [users, setUsers] = useState<UserRecord[]>([]);
  const [assignedUserId, setAssignedUserId] = useState<string | null>(null);
  const [isUsersLoading, setIsUsersLoading] = useState(false);
  const [showUserList, setShowUserList] = useState(false);
  const [usersError, setUsersError] = useState<string | null>(null);


  const [showHistory, setShowHistory] = useState(false);
  const [l2Timer, setL2Timer] = useState(92);
  const [l3Timer, setL3Timer] = useState(272);
  const [isActionLoading, setIsActionLoading] = useState(false);

  const [activity, setActivity] = useState<ActivityItem[]>([
    { id: 1, time: getCurrentTime(), text: "Waiting for alert selection" },
  ]);

  const assignedUser = useMemo(
    () => users.find((user) => user.id === assignedUserId) ?? null,
    [users, assignedUserId]
  );

  useEffect(() => {
    let cancelled = false;

    const loadUsers = async () => {
      try {
        setIsUsersLoading(true);
        setUsersError(null);

        const response = await getUsers();

        console.log("USERS API RESPONSE:", response);
        console.log("USERS DATA:", response.data);

        if (!cancelled) {
          setUsers(response.data);
          // Keep the alert unassigned until the operator explicitly selects a user.
          setAssignedUserId(null);
        }
      } catch (error) {
        console.error("FAILED TO LOAD USERS:", error);

        if (!cancelled) {
          setUsersError("Failed to load users");
          setUsers([]);
        }
      } finally {
        if (!cancelled) {
          setIsUsersLoading(false);
        }
      }
    };

    void loadUsers();

    return () => {
      cancelled = true;
    };
  }, []);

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

    const interval = setInterval(syncWorkflowFromBackend, 2000);

    return () => clearInterval(interval);
  }, [selectedAlert?.id]);


  // const handleAssignUser = async (userId: string) => {
  //   if (!selectedAlert?.id) {
  //     console.error("No alert selected");
  //     return;
  //   }

  //   if (status !== "ACKNOWLEDGED") {
  //     return;
  //   }

  //   try {
  //     setIsActionLoading(true);

  //     const response = await assignAlert(
  //       selectedAlert.id,
  //       {
  //         user_id: userId,
  //       }
  //     );

  //     console.log("Assignment successful:", response.data);

  //     setAssignedUserId(response.data.assigned_to);

  //     setShowUserList(false);

  //     // Update the alert in your local state if applicable
  //     setAlerts((currentAlerts) =>
  //       currentAlerts.map((alert) =>
  //         alert.id === selectedAlert.id
  //           ? {
  //               ...alert,
  //               assigned_to: response.data.assigned_to,
  //               assigned_username: response.data.username,
  //             }
  //           : alert
  //       )
  //     );
  //   } catch (error) {
  //     console.error("Failed to assign alert:", error);
  //   } finally {
  //     setIsActionLoading(false);
  //   }
  // };

  // const handleAssignUser = async (userId: string) => {
  //   if (!selectedAlert?.id) {
  //     console.error("No alert selected");
  //     return;
  //   }

  //   if (status !== "ACKNOWLEDGED") {
  //     return;
  //   }

  //   try {
  //     setIsActionLoading(true);

  //     const response = await assignAlert(
  //       selectedAlert.id,
  //       {
  //         user_id: userId,
  //       }
  //     );

  //     console.log("Assignment successful:", response.data);

  //     setAssignedUserId(response.data.assigned_to);
  //     setShowUserList(false);
  //   } catch (error) {
  //     console.error("Failed to assign alert:", error);
  //   } finally {
  //     setIsActionLoading(false);
  //   }
  // };

  const handleAssignUser = async (user: UserRecord) => {
    if (!selectedAlert?.id) {
      console.error("No alert selected");
      return;
    }

    // if (status !== "ACKNOWLEDGED") {
    //   console.warn("Alert must be acknowledged before assignment");
    //   return;
    // }

    try {
      setIsActionLoading(true);

      console.log("Assigning alert:", {
        alertId: selectedAlert.id,
        userId: user.id,
        username: user.username,
      });

      const response = await assignAlert(
        selectedAlert.id,
        {
          user_id: user.id,
        }
      );

      console.log("Assignment successful:", response.data);

      // Update UI only after backend succeeds
      setAssignedUserId(response.data.assigned_to);
      setShowUserList(false);

      addActivity(
        `Alert assigned to ${response.data.username}`
      );
    } catch (error) {
      console.error("Failed to assign alert:", error);
    } finally {
      setIsActionLoading(false);
    }
  };




  const progress = useMemo(() => {
    if (!sopData || !sopData.steps) return 0;
    const completed = sopData.steps.filter(
      (s: any) => s.status?.toLowerCase() === "completed" || s.status?.toLowerCase() === "skipped"
    ).length;
    if (sopData.steps.length === 0) return 0;
    return Math.round((completed / sopData.steps.length) * 100);
  }, [sopData]);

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



  const syncWorkflowFromBackend = async () => {
    if (!selectedAlert?.id) return;

    try {
      const sop = await getSopByAlert(selectedAlert.id);
      setSopData(sop);

      setStatus((prev) => {
        // Never leave CLOSED
        if (prev === "CLOSED") {
          return "CLOSED";
        }

        // SOP started
        if (sop?.status === "IN_PROGRESS") {
          return "IN_PROGRESS";
        }

        // SOP completed
        if (sop?.status === "COMPLETED") {
          return "RESOLVED";
        }

        // Before SOP starts
        const alertStatus = normalizeStatus(selectedAlert.status);

        if (
          alertStatus === "NEW" ||
          alertStatus === "ACKNOWLEDGED"
        ) {
          return alertStatus;
        }

        return prev;
      });

    } catch (err) {
      console.error(err);
    }
  };

  const refreshAlerts = async () => {
    const updatedAlerts = await getAlerts();
    setAlerts(updatedAlerts.items);
  };

  const handleAcknowledge = async () => {
    if (!selectedAlert?.id) {
      window.alert("Please select an alert first");
      return;
    }

    try {
      setIsActionLoading(true);

      await acknowledgeAlert(selectedAlert.id);

     // addActivity("Alert acknowledged");

      await refreshAlerts();

      await syncWorkflowFromBackend();

    } catch (error) {
      console.error(error);
      window.alert("Failed to acknowledge alert");
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleResolve = async () => {
    if (!selectedAlert?.id) return;

    try {
      setIsActionLoading(true);

      await resolveAlert(selectedAlert.id);

      addActivity("Alert resolved");

      await refreshAlerts();

      setStatus("RESOLVED");

    } finally {
      setIsActionLoading(false);
    }
  };

  const handleStart = () => {
    setStatus("IN_PROGRESS");
    addActivity("Alert handling started");
  };

  const handleClose = () => {
    setStatus("CLOSED");

    addActivity("Alert closed");
  };
  const handleForward = () => {
    addActivity("Alert forwarded to Supervisor");
  };



  const disabled = {
    acknowledge:
      !selectedAlert ||
      status !== "NEW" ||
      isActionLoading,

    start:
      !selectedAlert ||
      status !== "ACKNOWLEDGED" ||
      isActionLoading,

    resolve:
      !selectedAlert ||
      status !== "IN_PROGRESS" ||
      isActionLoading,

    close:
      !selectedAlert ||
      status !== "RESOLVED" ||
      isActionLoading,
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
            <div style={{ minWidth: 0 }}>
              <div style={muted(ui)}>Assigned To</div>

              <div style={mainText(ui)}>
                {isUsersLoading
                  ? "Loading..."
                  : assignedUser?.username ?? "Unassigned"}
              </div>

              {assignedUser?.email && (
                <div
                  style={{
                    color: ui.muted,
                    fontSize: 9,
                    marginTop: 3,
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  {assignedUser.email}
                </div>
              )}
            </div>

            <div style={assignRight}>
              {assignedUser && (
                <div
                  style={{
                    ...onlineBadge,
                    color: assignedUser.is_active
                      ? "#22c55e"
                      : "#ef4444",
                    background: assignedUser.is_active
                      ? "rgba(34,197,94,0.15)"
                      : "rgba(239,68,68,0.15)",
                  }}
                >
                  {assignedUser.is_active ? "ACTIVE" : "INACTIVE"}
                </div>
              )}

              <div style={userIcon(ui)}>👤</div>
            </div>
          </div>

          <div style={{ position: "relative", marginBottom: 10 }}>
            <button
              type="button"
              style={userSelectBtn(ui)}
              disabled={
                !selectedAlert ||
                status === "CLOSED" ||
                isUsersLoading
              }
              onClick={() => {
                console.log("User dropdown clicked. Users:", users);
                setShowUserList((prev) => !prev);
              }}
            >
              <span>
                {isUsersLoading
                  ? "Loading users..."
                  : assignedUser
                    ? `Assign to ${assignedUser.username}`
                    : "Select user"}
              </span>

              <span>{showUserList ? "▲" : "▼"}</span>
            </button>

            {showUserList && (
              <div style={userDropdown(ui)}>
                {isUsersLoading && (
                  <div style={emptyUserText(ui)}>
                    Loading users...
                  </div>
                )}

                {!isUsersLoading && usersError && (
                  <div style={emptyUserText(ui)}>
                    {usersError}
                  </div>
                )}

                {!isUsersLoading && !usersError && users.length === 0 && (
                  <div style={emptyUserText(ui)}>
                    No users found
                  </div>
                )}

                {!isUsersLoading && !usersError && users.map((user) => (
                  <button
                    key={user.id}
                    type="button"
                    disabled={!user.is_active}
                    style={{
                      ...userOption(ui),
                      opacity: user.is_active ? 1 : 0.45,
                      cursor: user.is_active
                        ? "pointer"
                        : "not-allowed",
                    }}
                    // onClick={() => {
                    //   if (!user.is_active) return;

                    //   setAssignedUserId(user.id);
                    //   setShowUserList(false);

                    //   addActivity(
                    //     `Alert assigned to ${user.username}`
                    //   );
                    // }}

                    onClick={() => {
                      if (!user.is_active) return;

                      handleAssignUser(user);
                    }}
                  >
                    <div style={userOptionIcon(ui)}>
                      👤
                    </div>

                    <div
                      style={{
                        flex: 1,
                        minWidth: 0,
                        textAlign: "left",
                      }}
                    >
                      <div
                        style={{
                          color: ui.text,
                          fontSize: 12,
                          fontWeight: 800,
                        }}
                      >
                        {user.username}
                      </div>

                      <div
                        style={{
                          color: ui.muted,
                          fontSize: 9,
                          marginTop: 2,
                        }}
                      >
                        {user.email}
                      </div>
                    </div>

                    <div
                      style={{
                        color: user.is_active
                          ? "#22c55e"
                          : "#ef4444",
                        fontSize: 9,
                        fontWeight: 800,
                      }}
                    >
                      {user.is_active ? "ACTIVE" : "INACTIVE"}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div style={actionRow}>
            <button
              style={secondaryBtn(ui)}
              disabled={
                !selectedAlert ||
                status === "CLOSED" ||
                !assignedUser
              }
              onClick={() => {
                if (!assignedUser) return;

                addActivity(
                  `Alert reassigned to ${assignedUser.username}`
                );

                setShowUserList(false);
              }}
            >
              ♙ REASSIGN
            </button>

            <button
              style={secondaryBtn(ui)}
              disabled={
                !selectedAlert ||
                status === "CLOSED"
              }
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


/**
 * Assignment user dropdown styles.
 * Keep these with the existing component styles.
 */
const userSelectBtn = (ui: ReturnType<typeof getUI>) => ({
  width: "100%",
  height: 38,
  borderRadius: 6,
  border: `1px solid ${ui.borderSoft}`,
  background: ui.secondaryBg,
  color: ui.textSoft,
  fontSize: 11,
  fontWeight: 700,
  cursor: "pointer",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  padding: "0 12px",
  boxSizing: "border-box" as const,
});

const userDropdown = (ui: ReturnType<typeof getUI>) => ({
  position: "absolute" as const,
  top: 42,
  left: 0,
  right: 0,
  zIndex: 99999,
  maxHeight: 260,
  overflowY: "auto" as const,
  background: ui.cardBg,
  border: `1px solid ${ui.border}`,
  borderRadius: 8,
  boxShadow: "0 15px 40px rgba(0,0,0,0.5)",
  padding: 5,
});

const userOption = (ui: ReturnType<typeof getUI>) => ({
  width: "100%",
  minHeight: 52,
  border: "none",
  borderBottom: `1px solid ${ui.borderSoft}`,
  background: "transparent",
  display: "flex",
  alignItems: "center",
  gap: 9,
  padding: "7px 8px",
  boxSizing: "border-box" as const,
});

const userOptionIcon = (ui: ReturnType<typeof getUI>) => ({
  width: 28,
  height: 28,
  borderRadius: "50%",
  border: `1px solid ${ui.border}`,
  background: ui.isDark ? "rgba(56,189,248,0.08)" : "#f1f5f9",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: 12,
  flexShrink: 0,
});

const emptyUserText = (ui: ReturnType<typeof getUI>) => ({
  padding: 15,
  textAlign: "center" as const,
  color: ui.muted,
  fontSize: 11,
});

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
  gap: 12,
  padding: "0 4px 8px 0",
  boxSizing: "border-box" as const,
};

const card = (ui: ReturnType<typeof getUI>) => ({
  width: "100%",
  boxSizing: "border-box" as const,
  background: ui.cardBg,
  border: `1px solid ${ui.border}`,
  borderRadius: 12,
  padding: 14,
  boxShadow: ui.shadow,
});

const header = (ui: ReturnType<typeof getUI>) => ({
  display: "flex",
  alignItems: "center",
  gap: 8,
  color: ui.accent,
  fontSize: 12.5,
  fontWeight: 800,
  letterSpacing: "0.8px",
  marginBottom: 12,
  whiteSpace: "nowrap" as const,
});

const headerGlow = (ui: ReturnType<typeof getUI>) => ({
  width: 3.5,
  height: 14,
  background: ui.accent,
  boxShadow: `0 0 10px ${ui.accent}`,
  borderRadius: 2,
});

const statusHeader = {
  display: "flex",
  justifyContent: "space-between",
  alignItems: "flex-end",
  marginBottom: 8,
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
    fontSize: 16,
    fontWeight: 900,
    marginTop: 2,
    lineHeight: 1.2,
  };
};

const progressText = (ui: ReturnType<typeof getUI>) => ({
  color: ui.accent,
  fontSize: 16,
  fontWeight: 900,
  lineHeight: 1.2,
});

const progressTrack = {
  height: 6,
  borderRadius: 10,
  background: "rgba(148,163,184,0.18)",
  overflow: "hidden",
};

const progressFill = (value: number) => ({
  width: `${value}%`,
  height: "100%",
  borderRadius: 10,
  background: "linear-gradient(90deg, #0284c7, #38bdf8)",
  transition: "width 0.3s ease",
});

const controlGrid = {
  display: "grid",
  gridTemplateColumns: "1fr 1fr",
  gap: 8,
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
    height: 44,
    borderRadius: 6,
    border: `1px solid ${disabled ? ui.borderSoft : colors[type].border}`,
    background: disabled ? ui.disabledBg : colors[type].bg,
    color: disabled ? ui.disabledText : colors[type].color,
    fontSize: 10.5,
    fontWeight: 800,
    cursor: disabled ? "not-allowed" : "pointer",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    textAlign: "center" as const,
    whiteSpace: "normal" as const,
    lineHeight: 1.15,
    padding: "0 6px",
    boxSizing: "border-box" as const,
    opacity: disabled ? 0.65 : 1,
    letterSpacing: "0.3px",
  };
};

const assignTop = {
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  marginBottom: 10,
  padding: "8px 10px",
  borderRadius: 6,
  background: "rgba(148,163,184,0.06)",
  border: "1px solid rgba(148,163,184,0.12)",
};

const assignRight = {
  display: "flex",
  alignItems: "center",
  gap: 8,
};

const muted = (ui: ReturnType<typeof getUI>) => ({
  color: ui.muted,
  fontSize: 10,
  fontWeight: 700,
  textTransform: "uppercase" as const,
  letterSpacing: "0.5px",
});

const mainText = (ui: ReturnType<typeof getUI>) => ({
  color: ui.text,
  fontSize: 13,
  fontWeight: 800,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap" as const,
  marginTop: 2,
  lineHeight: 1.2,
});

const onlineBadge = {
  color: "#22c55e",
  background: "rgba(34,197,94,0.15)",
  border: "1px solid rgba(34,197,94,0.25)",
  borderRadius: 4,
  padding: "3px 8px",
  fontSize: 10,
  fontWeight: 800,
  whiteSpace: "nowrap" as const,
  lineHeight: 1,
};

const userIcon = (ui: ReturnType<typeof getUI>) => ({
  width: 28,
  height: 28,
  borderRadius: "50%",
  border: `1px solid ${ui.border}`,
  color: ui.text,
  background: ui.isDark ? "rgba(255,255,255,0.05)" : "#ffffff",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  fontSize: 13,
  flexShrink: 0,
});

const actionRow = {
  display: "grid",
  gridTemplateColumns: "1fr 1fr",
  gap: 8,
};

const secondaryBtn = (ui: ReturnType<typeof getUI>) => ({
  width: "100%",
  height: 36,
  borderRadius: 6,
  border: `1px solid ${ui.borderSoft}`,
  background: ui.secondaryBg,
  color: ui.textSoft,
  fontSize: 11,
  fontWeight: 800,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  gap: 6,
  cursor: "pointer",
  transition: "all 0.15s ease",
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
