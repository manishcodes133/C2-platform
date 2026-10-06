import { CheckCircle2, Loader2, PlayCircle, RotateCcw, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import type { ThemeType } from "../../../theme";
import type { FieldSchemaEntry, RuleTestRequest, RuleTestResponse } from "../../../types/ruleEngine";
import { inputStyle, labelStyle } from "./formStyles";
import { buildSampleEvent, sampleVariants } from "./sampleEvent";

interface TestPanelProps {
  theme: ThemeType;
  triggerEvent: string;
  fields: FieldSchemaEntry[];
  testResult: RuleTestResponse | null;
  testing: boolean;
  onRun: (event: RuleTestRequest["event"], counters?: Record<string, number>) => void;
  onClear: () => void;
}

function FieldsForm({
  theme,
  eventJson,
  onChangePayloadKey,
}: {
  theme: ThemeType;
  eventJson: string;
  onChangePayloadKey: (key: string, value: unknown) => void;
}) {
  let payload: Record<string, unknown>;
  try {
    const parsed = JSON.parse(eventJson) as { payload?: Record<string, unknown> };
    payload = parsed.payload ?? {};
  } catch {
    return <p style={{ fontSize: 11, color: theme.colors.danger }}>The JSON is invalid — fix it in the JSON view.</p>;
  }
  const keys = Object.keys(payload);
  if (keys.length === 0) {
    return <p style={{ fontSize: 11, color: theme.colors.textMuted }}>This event has no payload fields.</p>;
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {keys.map((key) => {
        const value = payload[key];
        return (
          <div key={key}>
            <label style={labelStyle(theme)}>{key}</label>
            {typeof value === "boolean" ? (
              <select
                value={value ? "true" : "false"}
                onChange={(e) => onChangePayloadKey(key, e.target.value === "true")}
                style={inputStyle(theme)}
              >
                <option value="true">true</option>
                <option value="false">false</option>
              </select>
            ) : typeof value === "number" ? (
              <input
                type="number"
                step="any"
                value={value}
                onChange={(e) => onChangePayloadKey(key, e.target.value === "" ? 0 : Number(e.target.value))}
                style={inputStyle(theme)}
              />
            ) : (
              <input
                type="text"
                value={value === null || value === undefined ? "" : String(value)}
                onChange={(e) => onChangePayloadKey(key, e.target.value)}
                style={inputStyle(theme)}
              />
            )}
          </div>
        );
      })}
    </div>
  );
}

export default function TestPanel({ theme, triggerEvent, fields, testResult, testing, onRun, onClear }: TestPanelProps) {
  const [eventJson, setEventJson] = useState(() => JSON.stringify(buildSampleEvent(triggerEvent, fields), null, 2));
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [mode, setMode] = useState<"fields" | "json">("fields");
  // Counter values: [counter field path, value as typed]. Dry-run only.
  const [counterRows, setCounterRows] = useState<{ path: string; value: string }[]>([]);
  const counterFields = fields.filter((f) => f.path.startsWith("stats."));
  const variants = sampleVariants(triggerEvent, fields);
  const [resetCount, setResetCount] = useState(0); // remounts the example picker on Reset

  // The event type is always the trigger's: if the trigger changes, rebuild the sample.
  useEffect(() => {
    setEventJson(JSON.stringify(buildSampleEvent(triggerEvent, fields), null, 2));
    setJsonError(null);
    setCounterRows([]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [triggerEvent, fields.length]);

  // The JSON string is the single source of truth; the Fields view reads and
  // writes the payload inside it, so edits in either view show up in the other.
  const setPayloadKey = (key: string, value: unknown) => {
    try {
      const parsed = JSON.parse(eventJson) as Record<string, unknown>;
      const payload = { ...((parsed.payload as Record<string, unknown> | undefined) ?? {}), [key]: value };
      setEventJson(JSON.stringify({ ...parsed, payload }, null, 2));
      setJsonError(null);
    } catch {
      setJsonError("Invalid JSON — fix it in the JSON view first.");
    }
  };

  const handleReset = () => {
    setEventJson(JSON.stringify(buildSampleEvent(triggerEvent, fields), null, 2));
    setJsonError(null);
    setCounterRows([]);
    setResetCount((n) => n + 1);
    onClear();
  };

  const handleRun = () => {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(eventJson);
    } catch {
      setJsonError("Invalid JSON — fix the sample event before running.");
      return;
    }
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      setJsonError("The sample event must be a JSON object.");
      return;
    }
    // The type is not editable: a mismatched type would test the wrong thing.
    parsed.type = triggerEvent;
    const counters: Record<string, number> = {};
    for (const row of counterRows) {
      if (!row.path) continue;
      const n = Number(row.value);
      if (row.value.trim() === "" || !Number.isFinite(n) || n < 0) {
        setJsonError(`Counter value for ${row.path} must be a number of 0 or more.`);
        return;
      }
      counters[row.path] = n;
    }
    setJsonError(null);
    onRun(parsed as RuleTestRequest["event"], counters);
  };

  return (
    <div style={{ width: 340, flexShrink: 0, borderLeft: `1px solid ${theme.colors.border}`, background: theme.colors.surface, padding: theme.spacing.md, overflowY: "auto" }}>
      <h3 style={{ ...theme.typography.h3, color: theme.colors.textSecondary, margin: "0 0 12px 0" }}>Test</h3>

      {!triggerEvent && (
        <p style={{ fontSize: 12, color: theme.colors.textMuted }}>Configure the trigger node first.</p>
      )}

      {triggerEvent && (
        <>
          <h4 style={{ fontSize: 13, fontWeight: 700, color: theme.colors.textPrimary, margin: "0 0 4px 0" }}>Sample event</h4>
          <p style={{ fontSize: 11, color: theme.colors.textMuted, margin: "0 0 10px 0" }}>
            This is the event the rule will be tested against. Edit the values, then run the test — nothing is saved or
            actually triggered.
          </p>

          <label style={labelStyle(theme)}>Event type (follows the trigger)</label>
          <input type="text" value={triggerEvent} readOnly style={{ ...inputStyle(theme), opacity: 0.7, marginBottom: 8 }} />

          {variants.length > 0 && (
            <>
              <label style={labelStyle(theme)}>Example event</label>
              <select
                key={resetCount}
                defaultValue={variants[0].label}
                onChange={(e) => {
                  const picked = variants.find((v) => v.label === e.target.value);
                  if (picked) {
                    setEventJson(JSON.stringify(picked.event, null, 2));
                    setJsonError(null);
                  }
                }}
                style={{ ...inputStyle(theme), marginBottom: 8 }}
              >
                {variants.map((v) => (
                  <option key={v.label} value={v.label}>
                    {v.label}
                  </option>
                ))}
              </select>
            </>
          )}

          <div style={{ display: "flex", gap: 4, marginBottom: 8 }}>
            {(["fields", "json"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                style={{
                  padding: "4px 12px",
                  borderRadius: theme.radius.sm,
                  border: `1px solid ${mode === m ? theme.colors.primary : theme.colors.border}`,
                  background: mode === m ? "rgba(0,229,255,0.1)" : "transparent",
                  color: mode === m ? theme.colors.primary : theme.colors.textSecondary,
                  cursor: "pointer",
                  fontSize: 11,
                  fontWeight: 600,
                }}
              >
                {m === "fields" ? "Fields" : "JSON"}
              </button>
            ))}
          </div>

          {mode === "fields" && (
            <FieldsForm theme={theme} eventJson={eventJson} onChangePayloadKey={setPayloadKey} />
          )}
          {mode === "json" && (
            <textarea
              value={eventJson}
              onChange={(e) => setEventJson(e.target.value)}
              rows={14}
              spellCheck={false}
              style={{ ...inputStyle(theme), fontFamily: "monospace", fontSize: 11, resize: "vertical" }}
            />
          )}
          {jsonError && <p style={{ fontSize: 11, color: theme.colors.danger, marginTop: 4 }}>{jsonError}</p>}

          <h4 style={{ fontSize: 13, fontWeight: 700, color: theme.colors.textPrimary, margin: "14px 0 4px 0" }}>
            Counter values (optional)
          </h4>
          <p style={{ fontSize: 11, color: theme.colors.textMuted, margin: "0 0 8px 0" }}>
            Pretend a counter holds this value for this test only — nothing is saved. Leave empty to use the real, live
            counts.
          </p>
          {counterRows.map((row, i) => (
            <div key={i} style={{ display: "flex", gap: 6, marginBottom: 6 }}>
              <select
                value={row.path}
                onChange={(e) =>
                  setCounterRows((rows) => rows.map((r, j) => (j === i ? { ...r, path: e.target.value } : r)))
                }
                style={{ ...inputStyle(theme), flex: 1, minWidth: 0 }}
              >
                <option value="">Select counter…</option>
                {counterFields.map((f) => (
                  <option key={f.path} value={f.path}>
                    {f.path}
                  </option>
                ))}
              </select>
              <input
                type="number"
                min={0}
                step="any"
                value={row.value}
                placeholder="value"
                onChange={(e) =>
                  setCounterRows((rows) => rows.map((r, j) => (j === i ? { ...r, value: e.target.value } : r)))
                }
                style={{ ...inputStyle(theme), width: 70 }}
              />
              <button
                type="button"
                title="Remove this counter value"
                onClick={() => setCounterRows((rows) => rows.filter((_, j) => j !== i))}
                style={{
                  padding: "0 8px",
                  borderRadius: theme.radius.sm,
                  border: `1px solid ${theme.colors.border}`,
                  background: "transparent",
                  color: theme.colors.textSecondary,
                  cursor: "pointer",
                }}
              >
                ×
              </button>
            </div>
          ))}
          <button
            type="button"
            disabled={counterFields.length === 0}
            onClick={() => setCounterRows((rows) => [...rows, { path: counterFields[0]?.path ?? "", value: "" }])}
            style={{
              padding: "4px 10px",
              fontSize: 11,
              borderRadius: theme.radius.sm,
              border: `1px solid ${theme.colors.border}`,
              background: "transparent",
              color: theme.colors.textSecondary,
              cursor: counterFields.length === 0 ? "not-allowed" : "pointer",
            }}
          >
            + Add counter value
          </button>

          <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
            <button
              type="button"
              onClick={handleReset}
              title="Reset to a sample event generated from the schema"
              style={{
                display: "flex",
                alignItems: "center",
                gap: 6,
                padding: "7px 10px",
                borderRadius: theme.radius.sm,
                border: `1px solid ${theme.colors.border}`,
                background: "transparent",
                color: theme.colors.textSecondary,
                cursor: "pointer",
                fontSize: 12,
              }}
            >
              <RotateCcw size={13} /> Reset
            </button>
            <button
              type="button"
              onClick={handleRun}
              disabled={testing}
              style={{
                flex: 1,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                padding: "7px 10px",
                borderRadius: theme.radius.sm,
                border: `1px solid ${theme.colors.primary}`,
                background: "rgba(0,229,255,0.1)",
                color: theme.colors.primary,
                cursor: testing ? "wait" : "pointer",
                fontSize: 12,
                fontWeight: 600,
              }}
            >
              {testing ? <Loader2 size={13} className="animate-spin" /> : <PlayCircle size={13} />} Run test
            </button>
          </div>
        </>
      )}

      {testResult && (
        <div style={{ marginTop: 16 }}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 10px",
              borderRadius: theme.radius.sm,
              background: testResult.matched ? "rgba(0,255,156,0.1)" : "rgba(127,179,213,0.1)",
              color: testResult.matched ? theme.colors.success : theme.colors.textSecondary,
              fontSize: 12,
              fontWeight: 600,
            }}
          >
            {testResult.matched ? <CheckCircle2 size={14} /> : <XCircle size={14} />}
            {testResult.matched ? "Matched — an action was reached" : "Not matched — no action was reached"}
          </div>

          {testResult.error && (
            <p style={{ fontSize: 11, color: theme.colors.danger, marginTop: 6 }}>{testResult.error}</p>
          )}

          <h4 style={{ fontSize: 11, textTransform: "uppercase", color: theme.colors.textSecondary, marginTop: 14, marginBottom: 6 }}>
            Node results
          </h4>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {testResult.node_results.map((nr) => (
              <div
                key={nr.node_id}
                style={{
                  padding: "6px 8px",
                  borderRadius: theme.radius.sm,
                  border: `1px solid ${nr.error ? theme.colors.danger : theme.colors.border}`,
                  fontSize: 11,
                }}
              >
                <div style={{ color: theme.colors.textPrimary, fontWeight: 600 }}>
                  {nr.node_id} <span style={{ color: theme.colors.textMuted, fontWeight: 400 }}>({nr.node_type})</span>
                </div>
                {nr.reason && <div style={{ color: theme.colors.textSecondary, marginTop: 2 }}>{nr.reason}</div>}
                {nr.error && <div style={{ color: theme.colors.danger, marginTop: 2 }}>{nr.error}</div>}
              </div>
            ))}
          </div>

          <h4 style={{ fontSize: 11, textTransform: "uppercase", color: theme.colors.textSecondary, marginTop: 14, marginBottom: 6 }}>
            Would-be actions ({testResult.actions_would_run.length})
          </h4>
          {testResult.actions_would_run.length === 0 && (
            <p style={{ fontSize: 11, color: theme.colors.textMuted }}>No action was reached on this run.</p>
          )}
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {testResult.actions_would_run.map((a) => (
              <div
                key={a.node_id}
                style={{
                  padding: "6px 8px",
                  borderRadius: theme.radius.sm,
                  border: `1px solid ${theme.colors.success}`,
                  background: "rgba(0,255,156,0.05)",
                  fontSize: 11,
                }}
              >
                <div style={{ color: theme.colors.success, fontWeight: 600 }}>{a.type}</div>
                <pre style={{ margin: "4px 0 0 0", whiteSpace: "pre-wrap", color: theme.colors.textSecondary, fontFamily: "monospace" }}>
                  {JSON.stringify(a.params, null, 2)}
                </pre>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
