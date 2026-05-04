import { useContext, useMemo, useState, CSSProperties, useEffect } from "react";
import { ThemeContext } from "../../../context/ThemeContext";
import { Alert } from "../types/alert.types";

/* ================= TYPES ================= */

type StepStatus = "pending" | "active" | "completed" | "skipped";
type AlertStatus =
  | "NEW"
  | "ACKNOWLEDGED"
  | "IN_PROGRESS"
  | "RESOLVED"
  | "CLOSED";
type AlertDetailProps = {
  selectedAlert: Alert | null;
};

type Step = {
  id: number;
  title: string;
  desc: string;
  status: StepStatus;
  assigned?: string;
  startedAt?: string;
  completedAt?: string;
  duration?: string;
  note?: string;
};

/* ================= API READY LAYER ================= */
/* Later replace only this object with real backend APIs */

const sopApi = {
  async completeStep(stepId: number) {
    console.log("API READY → POST /api/sop/steps/complete", { stepId });
    return Promise.resolve({ success: true });
  },

  async skipStep(stepId: number) {
    console.log("API READY → POST /api/sop/steps/skip", { stepId });
    return Promise.resolve({ success: true });
  },

  async addNote(stepId: number, note: string) {
    console.log("API READY → POST /api/sop/steps/note", { stepId, note });
    return Promise.resolve({ success: true });
  },

  async updateAlertStatus(status: AlertStatus) {
    console.log("API READY → PATCH /api/alerts/status", { status });
    return Promise.resolve({ success: true });
  },
};

function normalizeStatus(status?: string): AlertStatus {
  if (status === "new") return "NEW";
  if (status === "acknowledged") return "ACKNOWLEDGED";
  if (status === "in-progress") return "IN_PROGRESS";
  if (status === "resolved") return "RESOLVED";
  if (status === "closed") return "CLOSED";
  return "NEW";
}

/* ================= MAIN COMPONENT ================= */

export default function AlertDetail({ selectedAlert }: AlertDetailProps) {
  const theme = useContext(ThemeContext);
  const isDark = theme?.mode !== "light";

  const [alertStatus, setAlertStatus] = useState<AlertStatus>(
    normalizeStatus(selectedAlert?.status),
  );

  useEffect(() => {
    setAlertStatus(normalizeStatus(selectedAlert?.status));
  }, [selectedAlert?.id, selectedAlert?.status]);

  const [activeTab, setActiveTab] = useState("SOP EXECUTION");
  const [openNote, setOpenNote] = useState<number | null>(null);
  const [noteInput, setNoteInput] = useState<Record<number, string>>({});

  const [steps, setSteps] = useState<Step[]>([
    {
      id: 1,
      title: "VERIFY SIGNAL DATA",
      desc: "Validate incoming radar signal and track information.",
      status: "completed",
      assigned: selectedAlert?.assignedTo || "Operator 1",      startedAt: "14:32:10",
      completedAt: "14:33:02",
      duration: "00:52",
    },
    {
      id: 2,
      title: "CROSS-CHECK RF/DF SIGNALS",
      desc: "Check for any RF jamming or DF emitter in the same sector.",
      status: "active",
      assigned: "Operator 1",
      startedAt: "14:33:02",
      duration: "00:01:18",
    },
    {
      id: 3,
      title: "NOTIFY SUPERVISOR",
      desc: "Inform supervisor with alert details and initial assessment.",
      status: "pending",
    },
    {
      id: 4,
      title: "INITIATE RESPONSE PROTOCOL",
      desc: "Execute response protocol as per escalation matrix.",
      status: "pending",
    },
  ]);

  const progress = useMemo(() => {
    const completed = steps.filter(
      (s) => s.status === "completed" || s.status === "skipped",
    ).length;

    return Math.round((completed / steps.length) * 100);
  }, [steps]);

  const currentActiveStep = steps.find((s) => s.status === "active");

  const moveToNextStep = async (
    index: number,
    type: "completed" | "skipped",
  ) => {
    const step = steps[index];
    if (!step || step.status !== "active") return;

    if (type === "completed") {
      await sopApi.completeStep(step.id);
    } else {
      await sopApi.skipStep(step.id);
    }

const updated: Step[] = steps.map((item, i): Step => {
  if (i === index) {
    return {
      ...item,
      status: type as StepStatus,
      completedAt: getCurrentTime(),
      duration: item.duration || "00:40",
    };
  }

  if (i === index + 1) {
    return {
      ...item,
      status: "active" as StepStatus,
      assigned: selectedAlert?.assignedTo || "Operator 1",
      startedAt: getCurrentTime(),
      duration: "LIVE",
    };
  }

  return item;
});

setSteps(updated);

    setSteps(updated);

    const allDone = updated.every(
      (s) => s.status === "completed" || s.status === "skipped",
    );

    if (allDone) {
      setAlertStatus("RESOLVED");
      await sopApi.updateAlertStatus("RESOLVED");
    }
  };

  const saveNote = async (stepId: number) => {
    const note = noteInput[stepId]?.trim();
    if (!note) return;

    await sopApi.addNote(stepId, note);

    setSteps((prev) => prev.map((s) => (s.id === stepId ? { ...s, note } : s)));

    setOpenNote(null);
  };

  return (
    <section style={container(isDark)}>
      {/* ================= ALERT HEADER ================= */}
      <div style={alertHeader}>
        <div style={alertIconBox}>⌖</div>

        <div style={alertMainInfo}>
          <div style={titleRow}>
            <h2 style={title}>{selectedAlert?.title || "No Alert Selected"}</h2>

            <span style={severityBadge}>
              {selectedAlert?.severity?.toUpperCase() || "N/A"}
            </span>
          </div>

          <div style={subText}>
            {selectedAlert
              ? `${selectedAlert.id} • ${selectedAlert.sourceDevice} • ${selectedAlert.sector}`
              : "Select an alert from the left panel"}
          </div>
        </div>

        {/* <div style={lockedBadge}>🔒 LOCKED</div> */}
      </div>

      {/* ================= SUMMARY META ================= */}
      <div style={summaryGrid}>
        <Meta
          label="STATUS"
          value={alertStatus.replace("_", " ")}
          color="#38bdf8"
        />
        <Meta
          label="STATUS"
          value={alertStatus.replace("_", " ")}
          color="#38bdf8"
        />
        <Meta
          label="PRIORITY"
          value={selectedAlert?.severity?.toUpperCase() || "-"}
          color="#f59e0b"
        />
        <Meta label="TYPE" value={selectedAlert?.type?.toUpperCase() || "-"} />
        <Meta label="FIRST SEEN" value={selectedAlert?.timestamp || "-"} />
        <Meta label="LAST UPDATE" value={getCurrentDateTime()} />
        <Meta
          label="SOURCE DEVICE"
          value={selectedAlert?.sourceDevice || "-"}
        />
        <Meta label="CATEGORY" value={selectedAlert?.title || "-"} />
        <Meta
          label="LOCATION"
          value={
            selectedAlert?.location
              ? `Lat: ${selectedAlert.location.lat} / Lon: ${selectedAlert.location.lon}`
              : "-"
          }
        />
        <Meta label="ASSIGNED TO" value={selectedAlert?.assignedTo || "-"} />
      </div>

      {/* ================= TABS ================= */}
      <div style={tabsWrap}>
        {[
          "SOP EXECUTION",
          //   "ALERT METADATA",
          //   "CORRELATED ALERTS (3)",
          //   "SIGNAL DATA",
          //   "HISTORY",
        ].map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            style={tabBtn(activeTab === tab)}
          >
            {tab}
          </button>
        ))}
      </div>

      {/* ================= CONTENT ================= */}
      <div style={contentPanel}>
        {activeTab === "SOP EXECUTION" ? (
          <>
            <div style={sopHeader}>
              <div>
                <span style={sopLabel}>SOP:</span>{" "}
                <span style={sopName}>
                  INTRUSION RESPONSE PROTOCOL{" "}
                  <span style={sopCode}>(SOP_INTRUSION)</span>
                </span>
              </div>

              <div style={progressBox}>
                <div style={progressTop}>
                  <span>PROGRESS</span>
                  <strong>{progress}%</strong>
                </div>
                <div style={progressTrack}>
                  <div style={progressFill(progress)} />
                </div>
              </div>
            </div>

            <div style={timeline}>
              {steps.map((step, index) => (
                <div key={step.id} style={timelineRow}>
                  <div style={rail}>
                    <div style={circle(step.status)}>
                      {step.status === "completed" ? "✓" : step.id}
                    </div>

                    {index !== steps.length - 1 && (
                      <div style={railLine(step.status)} />
                    )}
                  </div>

                  <div style={stepCard(step.status, isDark)}>
                    <div style={stepTop}>
                      <div style={stepIcon(step.status)}>
                        {step.status === "completed"
                          ? "✓"
                          : step.status === "active"
                            ? "〽"
                            : step.status === "skipped"
                              ? "⏭"
                              : "🔔"}
                      </div>

                      <div style={stepContent}>
                        <div style={stepTitleRow}>
                          <h3 style={stepTitle(step.status)}>{step.title}</h3>
                          <span style={stepStatusBadge(step.status)}>
                            {step.status.toUpperCase()}
                          </span>
                        </div>

                        <p style={stepDesc}>{step.desc}</p>

                        <div style={stepMetaRow}>
                          {step.status === "completed" && (
                            <>
                              <span>Completed by {step.assigned}</span>
                              <span>Completed at {step.completedAt}</span>
                            </>
                          )}

                          {step.status === "active" && (
                            <>
                              <span>Assigned to {step.assigned}</span>
                              <span>Started at {step.startedAt}</span>
                              <strong style={liveTime}>{step.duration}</strong>
                            </>
                          )}

                          {step.status === "pending" && (
                            <span>Waiting for previous step completion</span>
                          )}

                          {step.status === "skipped" && (
                            <span>
                              Skipped by Operator 1 at {step.completedAt}
                            </span>
                          )}
                        </div>

                        {step.note && <div style={noteBox}>📝 {step.note}</div>}

                        {step.status === "active" && (
                          <>
                            <div style={actionsRow}>
                              <button
                                style={primaryBtn}
                                onClick={() =>
                                  moveToNextStep(index, "completed")
                                }
                              >
                                ✓ MARK COMPLETE
                              </button>

                              <button
                                style={secondaryBtn}
                                onClick={() => setOpenNote(step.id)}
                              >
                                ▣ ADD NOTE
                              </button>

                              <button
                                style={secondaryBtn}
                                onClick={() => moveToNextStep(index, "skipped")}
                              >
                                ▷ SKIP STEP
                              </button>
                            </div>

                            {openNote === step.id && (
                              <div style={noteEditor}>
                                <textarea
                                  style={textarea}
                                  placeholder="Add operational note..."
                                  value={noteInput[step.id] || ""}
                                  onChange={(e) =>
                                    setNoteInput((prev) => ({
                                      ...prev,
                                      [step.id]: e.target.value,
                                    }))
                                  }
                                />

                                <div style={noteActionRow}>
                                  <button
                                    style={primaryBtnSmall}
                                    onClick={() => saveNote(step.id)}
                                  >
                                    SAVE NOTE
                                  </button>

                                  <button
                                    style={secondaryBtnSmall}
                                    onClick={() => setOpenNote(null)}
                                  >
                                    CANCEL
                                  </button>
                                </div>
                              </div>
                            )}
                          </>
                        )}
                      </div>

                      {step.duration && step.status !== "active" && (
                        <div style={durationText}>{step.duration}</div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div style={sopNotes}>
              <div>
                <div style={sopNotesTitle}>SOP NOTES</div>
                <div style={sopNotesText}>
                  {currentActiveStep
                    ? `Currently executing: ${currentActiveStep.title}`
                    : "All SOP steps completed."}
                </div>
              </div>

              <button
                style={addNoteMainBtn}
                onClick={() =>
                  currentActiveStep && setOpenNote(currentActiveStep.id)
                }
                disabled={!currentActiveStep}
              >
                ▣ ADD NOTE
              </button>
            </div>
          </>
        ) : (
          <div style={placeholderBox}>
            <h3 style={placeholderTitle}>{activeTab}</h3>
            <p style={placeholderText}>
              This section is API-ready. Data can be loaded from backend once
              the endpoint is available.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

/* ================= SMALL COMPONENTS ================= */

function Meta({
  label,
  value,
  color,
}: {
  label: string;
  value: string;
  color?: string;
}) {
  return (
    <div style={metaItem}>
      <div style={metaLabel}>{label}</div>
      <div style={{ ...metaValue, color: color || "#e5eefc" }}>{value}</div>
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

function getCurrentDateTime() {
  return new Date().toLocaleString("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });
}

/* ================= STYLES ================= */

const container = (dark: boolean): CSSProperties => ({
  width: "100%",
  height: "100%",
  minHeight: 0,
  overflow: "hidden",
  display: "flex",
  flexDirection: "column",
  borderRadius: 10,
  background: dark
    ? "linear-gradient(180deg, rgba(2,12,27,0.98), rgba(3,18,36,0.96))"
    : "#ffffff",
  border: "1px solid rgba(14,165,233,0.22)",
  boxSizing: "border-box",
});

const alertHeader: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "54px minmax(0, 1fr) auto",
  alignItems: "center",
  gap: 14,
  padding: "14px 16px",
  borderBottom: "1px solid rgba(148,163,184,0.12)",
  flexShrink: 0,
};

const alertIconBox: CSSProperties = {
  width: 46,
  height: 46,
  borderRadius: 8,
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  background: "rgba(239,68,68,0.13)",
  color: "#ef4444",
  fontSize: 28,
  boxShadow: "0 0 22px rgba(239,68,68,0.16)",
};

const alertMainInfo: CSSProperties = {
  minWidth: 0,
};

const titleRow: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 10,
  minWidth: 0,
};

const title: CSSProperties = {
  margin: 0,
  color: "#e5eefc",
  fontSize: 20,
  fontWeight: 900,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};

const severityBadge: CSSProperties = {
  color: "#ef4444",
  border: "1px solid rgba(239,68,68,0.6)",
  background: "rgba(239,68,68,0.12)",
  borderRadius: 5,
  padding: "4px 10px",
  fontSize: 11,
  fontWeight: 900,
  flexShrink: 0,
};

const subText: CSSProperties = {
  color: "#94a3b8",
  fontSize: 12,
  marginTop: 5,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};

const lockedBadge: CSSProperties = {
  color: "#ef4444",
  border: "1px solid rgba(239,68,68,0.5)",
  background: "rgba(239,68,68,0.1)",
  borderRadius: 6,
  padding: "5px 11px",
  fontSize: 11,
  fontWeight: 900,
  whiteSpace: "nowrap",
};

const summaryGrid: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
  gap: 12,
  padding: "12px 16px",
  borderBottom: "1px solid rgba(148,163,184,0.12)",
  flexShrink: 0,
};

const metaItem: CSSProperties = {
  minWidth: 0,
};

const metaLabel: CSSProperties = {
  color: "#7c8aa3",
  fontSize: 10,
  fontWeight: 800,
  marginBottom: 4,
};

const metaValue: CSSProperties = {
  fontSize: 12,
  fontWeight: 900,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
};

const tabsWrap: CSSProperties = {
  display: "flex",
  gap: 2,
  padding: "0 16px",
  borderBottom: "1px solid rgba(148,163,184,0.12)",
  flexShrink: 0,
  overflowX: "auto",
};

const tabBtn = (active: boolean): CSSProperties => ({
  height: 42,
  border: "none",
  borderBottom: active ? "2px solid #38bdf8" : "2px solid transparent",
  background: "transparent",
  color: active ? "#38bdf8" : "#94a3b8",
  fontSize: 12,
  fontWeight: 900,
  padding: "0 14px",
  cursor: "pointer",
  whiteSpace: "nowrap",
});

const contentPanel: CSSProperties = {
  flex: 1,
  minHeight: 0,
  overflow: "hidden",
  padding: 12,
  display: "flex",
  flexDirection: "column",
};

const sopHeader: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) 210px",
  alignItems: "center",
  gap: 16,
  padding: "12px 12px",
  borderRadius: 8,
  background: "rgba(2,12,27,0.5)",
  border: "1px solid rgba(148,163,184,0.12)",
  flexShrink: 0,
};

const sopLabel: CSSProperties = {
  color: "#38bdf8",
  fontWeight: 900,
  fontSize: 12,
};

const sopName: CSSProperties = {
  color: "#e5eefc",
  fontWeight: 900,
  fontSize: 12,
};

const sopCode: CSSProperties = {
  color: "#94a3b8",
  fontWeight: 700,
};

const progressBox: CSSProperties = {
  minWidth: 0,
};

const progressTop: CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  color: "#94a3b8",
  fontSize: 10,
  fontWeight: 900,
  marginBottom: 5,
};

const progressTrack: CSSProperties = {
  height: 7,
  background: "rgba(148,163,184,0.18)",
  borderRadius: 20,
  overflow: "hidden",
};

const progressFill = (value: number): CSSProperties => ({
  width: `${value}%`,
  height: "100%",
  background: "linear-gradient(90deg, #0284c7, #38bdf8)",
  borderRadius: 20,
  transition: "width 0.25s ease",
});

const timeline: CSSProperties = {
  flex: 1,
  minHeight: 0,
  overflowY: "auto",
  overflowX: "hidden",
  display: "flex",
  flexDirection: "column",
  gap: 14,
  padding: "14px 4px 10px 0",
};

const timelineRow: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "44px minmax(0, 1fr)",
  gap: 12,
  alignItems: "stretch",
};

const rail: CSSProperties = {
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
};

const circle = (status: StepStatus): CSSProperties => {
  const color =
    status === "completed"
      ? "#22c55e"
      : status === "active"
        ? "#38bdf8"
        : status === "skipped"
          ? "#f59e0b"
          : "#475569";

  return {
    width: 30,
    height: 30,
    borderRadius: "50%",
    border: `2px solid ${color}`,
    color,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 12,
    fontWeight: 900,
    boxShadow: status === "active" ? `0 0 16px ${color}55` : "none",
    flexShrink: 0,
  };
};

const railLine = (status: StepStatus): CSSProperties => ({
  width: 2,
  flex: 1,
  minHeight: 44,
  background:
    status === "completed"
      ? "#22c55e"
      : status === "active"
        ? "linear-gradient(#38bdf8, #1e293b)"
        : "#1e293b",
});

const stepCard = (status: StepStatus, dark: boolean): CSSProperties => {
  const active = status === "active";
  const completed = status === "completed";

  return {
    width: "100%",
    minWidth: 0,
    padding: 13,
    borderRadius: 9,
    boxSizing: "border-box",
    background: completed
      ? "rgba(34,197,94,0.08)"
      : active
        ? "rgba(14,165,233,0.1)"
        : dark
          ? "rgba(15,23,42,0.62)"
          : "#f8fafc",
    border: active
      ? "1px solid rgba(14,165,233,0.75)"
      : completed
        ? "1px solid rgba(34,197,94,0.22)"
        : "1px solid rgba(148,163,184,0.14)",
    boxShadow: active ? "0 0 24px rgba(14,165,233,0.13)" : "none",
  };
};

const stepTop: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "42px minmax(0, 1fr) auto",
  gap: 12,
  alignItems: "start",
};

const stepIcon = (status: StepStatus): CSSProperties => {
  const color =
    status === "completed"
      ? "#22c55e"
      : status === "active"
        ? "#38bdf8"
        : status === "skipped"
          ? "#f59e0b"
          : "#64748b";

  return {
    width: 38,
    height: 38,
    borderRadius: 8,
    background: `${color}18`,
    border: `1px solid ${color}33`,
    color,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    fontSize: 18,
    flexShrink: 0,
  };
};

const stepContent: CSSProperties = {
  minWidth: 0,
};

const stepTitleRow: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) auto",
  gap: 10,
  alignItems: "center",
};

const stepTitle = (status: StepStatus): CSSProperties => ({
  margin: 0,
  color:
    status === "completed"
      ? "#22c55e"
      : status === "active"
        ? "#38bdf8"
        : "#cbd5e1",
  fontSize: 14,
  fontWeight: 900,
  overflow: "hidden",
  textOverflow: "ellipsis",
  whiteSpace: "nowrap",
});

const stepStatusBadge = (status: StepStatus): CSSProperties => {
  const color =
    status === "completed"
      ? "#22c55e"
      : status === "active"
        ? "#38bdf8"
        : status === "skipped"
          ? "#f59e0b"
          : "#94a3b8";

  return {
    color,
    background: `${color}18`,
    border: `1px solid ${color}28`,
    borderRadius: 6,
    padding: "4px 9px",
    fontSize: 10,
    fontWeight: 900,
    whiteSpace: "nowrap",
  };
};

const stepDesc: CSSProperties = {
  color: "#94a3b8",
  fontSize: 12,
  margin: "6px 0 0",
  lineHeight: 1.35,
};

const stepMetaRow: CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  gap: "8px 18px",
  color: "#94a3b8",
  fontSize: 11,
  marginTop: 10,
};

const liveTime: CSSProperties = {
  color: "#38bdf8",
  marginLeft: "auto",
};

const actionsRow: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "1fr 1fr 1fr",
  gap: 10,
  marginTop: 14,
};

const primaryBtn: CSSProperties = {
  height: 38,
  borderRadius: 6,
  border: "1px solid rgba(14,165,233,0.65)",
  background: "linear-gradient(135deg, #0284c7, #1d4ed8)",
  color: "#e0f2fe",
  fontSize: 12,
  fontWeight: 900,
  cursor: "pointer",
};

const secondaryBtn: CSSProperties = {
  height: 38,
  borderRadius: 6,
  border: "1px solid rgba(148,163,184,0.22)",
  background: "rgba(15,23,42,0.72)",
  color: "#cbd5e1",
  fontSize: 12,
  fontWeight: 900,
  cursor: "pointer",
};

const primaryBtnSmall: CSSProperties = {
  ...primaryBtn,
  height: 34,
  padding: "0 14px",
};

const secondaryBtnSmall: CSSProperties = {
  ...secondaryBtn,
  height: 34,
  padding: "0 14px",
};

const noteBox: CSSProperties = {
  marginTop: 10,
  padding: 9,
  borderRadius: 7,
  color: "#cbd5e1",
  fontSize: 12,
  background: "rgba(148,163,184,0.09)",
  border: "1px solid rgba(148,163,184,0.14)",
};

const noteEditor: CSSProperties = {
  marginTop: 12,
  padding: 10,
  borderRadius: 8,
  background: "rgba(2,12,27,0.7)",
  border: "1px solid rgba(14,165,233,0.22)",
};

const textarea: CSSProperties = {
  width: "100%",
  minHeight: 68,
  resize: "vertical",
  borderRadius: 7,
  border: "1px solid rgba(148,163,184,0.22)",
  background: "rgba(15,23,42,0.9)",
  color: "#e5eefc",
  outline: "none",
  padding: 10,
  boxSizing: "border-box",
  fontSize: 12,
};

const noteActionRow: CSSProperties = {
  display: "flex",
  gap: 8,
  justifyContent: "flex-end",
  marginTop: 8,
};

const durationText: CSSProperties = {
  color: "#94a3b8",
  fontSize: 11,
  whiteSpace: "nowrap",
};

const sopNotes: CSSProperties = {
  flexShrink: 0,
  marginTop: 10,
  padding: 12,
  borderRadius: 8,
  background: "rgba(2,12,27,0.54)",
  border: "1px solid rgba(148,163,184,0.13)",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: 12,
};

const sopNotesTitle: CSSProperties = {
  color: "#cbd5e1",
  fontSize: 12,
  fontWeight: 900,
};

const sopNotesText: CSSProperties = {
  color: "#94a3b8",
  fontSize: 11,
  marginTop: 4,
};

const addNoteMainBtn: CSSProperties = {
  height: 34,
  borderRadius: 6,
  border: "1px solid rgba(148,163,184,0.22)",
  background: "rgba(15,23,42,0.72)",
  color: "#cbd5e1",
  fontSize: 11,
  fontWeight: 900,
  padding: "0 14px",
  cursor: "pointer",
  whiteSpace: "nowrap",
};

const placeholderBox: CSSProperties = {
  flex: 1,
  minHeight: 0,
  borderRadius: 8,
  border: "1px solid rgba(148,163,184,0.14)",
  background: "rgba(15,23,42,0.5)",
  display: "flex",
  flexDirection: "column",
  alignItems: "center",
  justifyContent: "center",
  textAlign: "center",
  padding: 24,
};

const placeholderTitle: CSSProperties = {
  color: "#38bdf8",
  fontSize: 16,
  margin: 0,
};

const placeholderText: CSSProperties = {
  color: "#94a3b8",
  fontSize: 12,
  maxWidth: 360,
};
