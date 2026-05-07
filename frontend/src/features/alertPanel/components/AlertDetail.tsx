import { useContext, useMemo, useState, CSSProperties, useEffect } from "react";
import { ThemeContext } from "../../../context/ThemeContext";
import { Alert } from "../types/alert.types";
import {
  acknowledgeAlert,
  resolveAlert,
  getSopByAlert,
  launchSop,
  completeSopStep,
  addSopStepNote,
} from "../services/alertApi";

type StepStatus = "pending" | "active" | "completed" | "skipped";
type AlertStatus =
  | "NEW"
  | "ACKNOWLEDGED"
  | "IN_PROGRESS"
  | "RESOLVED"
  | "CLOSED";

type AlertDetailProps = {
  selectedAlert: Alert | null;
  onUpdated?: () => void | Promise<void>;
};

type Step = {
  id: string;
  stepOrder: number;
  title: string;
  desc: string;
  status: StepStatus;
  assigned?: string;
  startedAt?: string;
  completedAt?: string;
  duration?: string;
  note?: string;
};

function normalizeStatus(status?: string): AlertStatus {
  const s = status?.toUpperCase().replace("-", "_");

  if (s === "ACKNOWLEDGED") return "ACKNOWLEDGED";
  if (s === "IN_PROGRESS") return "IN_PROGRESS";
  if (s === "RESOLVED") return "RESOLVED";
  if (s === "CLOSED") return "CLOSED";

  return "NEW";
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

function createPendingSteps(): Step[] {
  return [
    {
      id: "local-step-1",
      stepOrder: 1,
      title: "VERIFY SIGNAL DATA",
      desc: "Validate incoming signal, alert source, location and severity.",
      status: "pending",
    },
    {
      id: "local-step-2",
      stepOrder: 2,
      title: "CROSS-CHECK RF / DF / JAMMER DATA",
      desc: "Check related module data before taking operational action.",
      status: "pending",
    },
    {
      id: "local-step-3",
      stepOrder: 3,
      title: "CONFIRM OPERATIONAL IMPACT",
      desc: "Confirm whether the alert impacts active operations.",
      status: "pending",
    },
    {
      id: "local-step-4",
      stepOrder: 4,
      title: "RESOLVE ALERT",
      desc: "Resolve the alert after SOP verification is completed.",
      status: "pending",
    },
  ];
}

function mapBackendSopSteps(sop: any): Step[] {
  return (sop?.steps || []).map((step: any) => ({
    id: step.id,
    stepOrder: step.step_order,
    title: step.title,
    desc: step.description,
    status: step.status?.toLowerCase() || "pending",
    assigned: step.assigned_to || "Operator 1",
    startedAt: step.started_at
      ? new Date(step.started_at).toLocaleTimeString("en-IN")
      : undefined,
    completedAt: step.completed_at
      ? new Date(step.completed_at).toLocaleTimeString("en-IN")
      : undefined,
    duration: step.status === "ACTIVE" ? "LIVE" : "00:40",
    note: step.note || undefined,
  }));
}

export default function AlertDetail({
  selectedAlert,
  onUpdated,
}: AlertDetailProps) {
  const theme = useContext(ThemeContext);
  const isDark = theme?.mode !== "light";

  const [alertStatus, setAlertStatus] = useState<AlertStatus>(
    normalizeStatus(selectedAlert?.status)
  );

  const [sopLaunched, setSopLaunched] = useState(false);
  const [steps, setSteps] = useState<Step[]>(createPendingSteps());
  const [openNote, setOpenNote] = useState<string | null>(null);
  const [noteInput, setNoteInput] = useState<Record<string, string>>({});
  const [isActionLoading, setIsActionLoading] = useState(false);

  useEffect(() => {
    const loadSop = async () => {
      if (!selectedAlert) return;

      const nextStatus = normalizeStatus(selectedAlert.status);

      setAlertStatus(nextStatus);
      setSopLaunched(false);
      setSteps(createPendingSteps());
      setOpenNote(null);
      setNoteInput({});

      if (nextStatus === "ACKNOWLEDGED" || nextStatus === "IN_PROGRESS") {
        try {
          const sop = await getSopByAlert(selectedAlert.id);

          if (sop) {
            setSopLaunched(true);
            setAlertStatus(
              sop.status === "COMPLETED" ? "RESOLVED" : "IN_PROGRESS"
            );
            setSteps(mapBackendSopSteps(sop));
          }
        } catch (error) {
          console.log("No SOP launched yet");
        }
      }
    };

    loadSop();
  }, [selectedAlert?.id, selectedAlert?.status]);

  const progress = useMemo(() => {
    if (!sopLaunched) return 0;

    const completed = steps.filter(
      (s) => s.status === "completed" || s.status === "skipped"
    ).length;

    return Math.round((completed / steps.length) * 100);
  }, [steps, sopLaunched]);

  const currentActiveStep = steps.find((s) => s.status === "active");

  const handleAcknowledge = async () => {
    if (!selectedAlert) return;

    try {
      setIsActionLoading(true);

      await acknowledgeAlert(selectedAlert.id);

      setAlertStatus("ACKNOWLEDGED");
      setSopLaunched(false);
      setSteps(createPendingSteps());

      await onUpdated?.();
    } catch (error) {
      console.error(error);
      window.alert("Failed to acknowledge alert");
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleLaunchSop = async () => {
    if (!selectedAlert) return;

    try {
      setIsActionLoading(true);

      const sop = await launchSop(selectedAlert.id);

      setSopLaunched(true);
      setAlertStatus("IN_PROGRESS");
      setSteps(mapBackendSopSteps(sop));
    } catch (error) {
      console.error(error);
      window.alert("Failed to launch SOP");
    } finally {
      setIsActionLoading(false);
    }
  };

  const handleResolve = async () => {
    if (!selectedAlert) return;

    try {
      setIsActionLoading(true);

      await resolveAlert(selectedAlert.id);

      setAlertStatus("RESOLVED");

      setSteps((prev) =>
        prev.map((step) => ({
          ...step,
          status: "completed",
          completedAt: step.completedAt || getCurrentTime(),
          duration:
            step.duration === "LIVE" ? "00:40" : step.duration || "00:40",
        }))
      );

      await onUpdated?.();
    } catch (error) {
      console.error(error);
      window.alert("Failed to resolve alert");
    } finally {
      setIsActionLoading(false);
    }
  };

  const moveToNextStep = async (index: number) => {
    const step = steps[index];

    if (!step || step.status !== "active") return;

    try {
      setIsActionLoading(true);

      const sop = await completeSopStep(step.id, step.note);

      setSteps(mapBackendSopSteps(sop));

      if (sop.status === "COMPLETED") {
        await handleResolve();
      }
    } catch (error) {
      console.error(error);
      window.alert("Failed to complete SOP step");
    } finally {
      setIsActionLoading(false);
    }
  };

  const saveNote = async (stepId: string) => {
    const note = noteInput[stepId]?.trim();
    if (!note) return;

    try {
      await addSopStepNote(stepId, note);

      setSteps((prev) =>
        prev.map((s) => (s.id === stepId ? { ...s, note } : s))
      );

      setOpenNote(null);
    } catch (error) {
      console.error(error);
      window.alert("Failed to save note");
    }
  };

  if (!selectedAlert) {
    return (
      <section style={container(isDark)}>
        <div style={emptyState}>
          <h3 style={placeholderTitle}>No Alert Selected</h3>
          <p style={placeholderText}>Select an alert from the left panel.</p>
        </div>
      </section>
    );
  }

  return (
    <section style={container(isDark)}>
      <div style={alertHeader}>
        <div style={alertIconBox}>⌖</div>

        <div style={alertMainInfo}>
          <div style={titleRow}>
            <h2 style={title}>{selectedAlert.title}</h2>
            <span style={severityBadge}>
              {selectedAlert.severity?.toUpperCase() || "N/A"}
            </span>
          </div>

          <div style={subText}>
            {`${selectedAlert.id} • ${selectedAlert.sourceDevice || "-"} • ${
              selectedAlert.sector || "-"
            }`}
          </div>
        </div>
      </div>

      <div style={summaryGrid}>
        <Meta
          label="STATUS"
          value={alertStatus.replace("_", " ")}
          color="#38bdf8"
        />
        <Meta
          label="SOP STATUS"
          value={sopLaunched ? "LAUNCHED" : "NOT LAUNCHED"}
          color="#22c55e"
        />
        <Meta label="PROGRESS" value={`${progress}%`} color="#22c55e" />
        <Meta
          label="PRIORITY"
          value={selectedAlert.severity?.toUpperCase() || "-"}
          color="#f59e0b"
        />
        <Meta label="TYPE" value={selectedAlert.type?.toUpperCase() || "-"} />
        <Meta label="FIRST SEEN" value={selectedAlert.timestamp || "-"} />
        <Meta label="LAST UPDATE" value={getCurrentDateTime()} />
        <Meta label="SOURCE DEVICE" value={selectedAlert.sourceDevice || "-"} />
        <Meta
          label="LOCATION"
          value={
            selectedAlert.location
              ? `Lat: ${selectedAlert.location.lat} / Lon: ${selectedAlert.location.lon}`
              : "-"
          }
        />
        <Meta label="ASSIGNED TO" value={selectedAlert.assignedTo || "-"} />
      </div>

      <div style={contentPanel}>
        <div style={sopHeader}>
          <div>
            <span style={sopLabel}>SOP:</span>{" "}
            <span style={sopName}>
              ALERT RESPONSE PROTOCOL{" "}
              <span style={sopCode}>(SOP_ALERT_RESPONSE)</span>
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

        {alertStatus === "NEW" && (
          <div style={gateBox}>
            <h3 style={gateTitle}>Alert is NEW</h3>
            <p style={gateText}>
              Operator must acknowledge this alert before launching the SOP.
            </p>

            <button
              style={primaryBtn}
              disabled={isActionLoading}
              onClick={handleAcknowledge}
            >
              {isActionLoading ? "ACKNOWLEDGING..." : "✓ ACKNOWLEDGE ALERT"}
            </button>
          </div>
        )}

        {alertStatus === "ACKNOWLEDGED" && !sopLaunched && (
          <div style={gateBox}>
            <h3 style={gateTitle}>Alert Acknowledged</h3>
            <p style={gateText}>
              The alert is accepted by the operator. Now launch SOP to start the
              response process.
            </p>

            <button
              style={primaryBtn}
              disabled={isActionLoading}
              onClick={handleLaunchSop}
            >
              {isActionLoading ? "LAUNCHING..." : "🚀 LAUNCH SOP"}
            </button>
          </div>
        )}

        {(sopLaunched || alertStatus === "RESOLVED") && (
          <>
            <div style={timeline}>
              {steps.map((step, index) => (
                <div key={step.id} style={timelineRow}>
                  <div style={rail}>
                    <div style={circle(step.status)}>
                      {step.status === "completed" ? "✓" : step.stepOrder}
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
                              <span>
                                Completed by {step.assigned || "Operator 1"}
                              </span>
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
                            <span>Skipped at {step.completedAt}</span>
                          )}
                        </div>

                        {step.note && <div style={noteBox}>📝 {step.note}</div>}

                        {step.status === "active" &&
                          alertStatus !== "RESOLVED" && (
                            <>
                              <div style={actionsRow}>
                                <button
                                  style={primaryBtn}
                                  disabled={isActionLoading}
                                  onClick={() => moveToNextStep(index)}
                                >
                                  {step.stepOrder === 4
                                    ? "✓ COMPLETE & RESOLVE"
                                    : "✓ MARK COMPLETE"}
                                </button>

                                <button
                                  style={secondaryBtn}
                                  onClick={() => setOpenNote(step.id)}
                                  disabled={isActionLoading}
                                >
                                  ▣ ADD NOTE
                                </button>

                                <button style={secondaryBtn} disabled>
                                  ⇄ FORWARD
                                </button>

                                <button style={secondaryBtn} disabled>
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
        )}
      </div>
    </section>
  );
}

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

const emptyState: CSSProperties = {
  flex: 1,
  display: "flex",
  flexDirection: "column",
  justifyContent: "center",
  alignItems: "center",
  textAlign: "center",
  padding: 24,
};

const alertHeader: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "54px minmax(0, 1fr)",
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
};

const alertMainInfo: CSSProperties = { minWidth: 0 };

const titleRow: CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: 10,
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
};

const subText: CSSProperties = {
  color: "#94a3b8",
  fontSize: 12,
  marginTop: 5,
};

const summaryGrid: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(5, minmax(0, 1fr))",
  gap: 12,
  padding: "12px 16px",
  borderBottom: "1px solid rgba(148,163,184,0.12)",
  flexShrink: 0,
};

const metaItem: CSSProperties = { minWidth: 0 };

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
  padding: "12px",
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

const progressBox: CSSProperties = { minWidth: 0 };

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

const gateBox: CSSProperties = {
  marginTop: 16,
  padding: 24,
  borderRadius: 10,
  background: "rgba(15,23,42,0.68)",
  border: "1px solid rgba(14,165,233,0.25)",
  textAlign: "center",
};

const gateTitle: CSSProperties = {
  color: "#38bdf8",
  fontSize: 18,
  fontWeight: 900,
  margin: 0,
};

const gateText: CSSProperties = {
  color: "#94a3b8",
  fontSize: 13,
  margin: "8px 0 18px",
};

const timeline: CSSProperties = {
  flex: 1,
  minHeight: 0,
  overflowY: "auto",
  display: "flex",
  flexDirection: "column",
  gap: 14,
  padding: "14px 4px 10px 0",
};

const timelineRow: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "44px minmax(0, 1fr)",
  gap: 12,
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
  };
};

const railLine = (status: StepStatus): CSSProperties => ({
  width: 2,
  flex: 1,
  minHeight: 44,
  background: status === "completed" ? "#22c55e" : "#1e293b",
});

const stepCard = (status: StepStatus, dark: boolean): CSSProperties => ({
  padding: 13,
  borderRadius: 9,
  background:
    status === "completed"
      ? "rgba(34,197,94,0.08)"
      : status === "active"
      ? "rgba(14,165,233,0.1)"
      : dark
      ? "rgba(15,23,42,0.62)"
      : "#f8fafc",
  border:
    status === "active"
      ? "1px solid rgba(14,165,233,0.75)"
      : "1px solid rgba(148,163,184,0.14)",
});

const stepTop: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "42px minmax(0, 1fr) auto",
  gap: 12,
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
  };
};

const stepContent: CSSProperties = { minWidth: 0 };

const stepTitleRow: CSSProperties = {
  display: "grid",
  gridTemplateColumns: "minmax(0, 1fr) auto",
  gap: 10,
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
  };
};

const stepDesc: CSSProperties = {
  color: "#94a3b8",
  fontSize: 12,
  margin: "6px 0 0",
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
  gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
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
  padding: "0 16px",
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
};

const secondaryBtnSmall: CSSProperties = {
  ...secondaryBtn,
  height: 34,
};

const noteBox: CSSProperties = {
  marginTop: 10,
  padding: 9,
  borderRadius: 7,
  color: "#cbd5e1",
  fontSize: 12,
  background: "rgba(148,163,184,0.09)",
};

const noteEditor: CSSProperties = {
  marginTop: 12,
  padding: 10,
  borderRadius: 8,
  background: "rgba(2,12,27,0.7)",
};

const textarea: CSSProperties = {
  width: "100%",
  minHeight: 68,
  borderRadius: 7,
  border: "1px solid rgba(148,163,184,0.22)",
  background: "rgba(15,23,42,0.9)",
  color: "#e5eefc",
  padding: 10,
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
};

const sopNotes: CSSProperties = {
  marginTop: 10,
  padding: 12,
  borderRadius: 8,
  background: "rgba(2,12,27,0.54)",
  border: "1px solid rgba(148,163,184,0.13)",
  display: "flex",
  justifyContent: "space-between",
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
};

const placeholderTitle: CSSProperties = {
  color: "#38bdf8",
  fontSize: 16,
  margin: 0,
};

const placeholderText: CSSProperties = {
  color: "#94a3b8",
  fontSize: 12,
};