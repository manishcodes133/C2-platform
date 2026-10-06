import { Trash2 } from "lucide-react";
import type { ThemeType } from "../../../theme";
import type {
  ActionNodeData,
  ConditionNodeData,
  FieldSchemaEntry,
  LogicNodeData,
  RuleSchemaResponse,
  TriggerNodeData,
} from "../../../types/ruleEngine";
import { fieldGroupStyle, inputStyle, labelStyle, selectStyle } from "./formStyles";
import { defaultActionData } from "./nodeDefaults";
import type { FlowNode, FlowNodeData } from "./graphConvert";
import TemplateFieldChips, { useCursorInsert } from "./TemplateFieldChips";
import ValueInput from "./ValueInput";

interface SettingsPanelProps {
  theme: ThemeType;
  node: FlowNode | null;
  schema: RuleSchemaResponse | null;
  schemaLoading: boolean;
  onChange: (nodeId: string, data: FlowNodeData) => void;
  onDeleteNode: (nodeId: string) => void;
}

export default function SettingsPanel({ theme, node, schema, schemaLoading, onChange, onDeleteNode }: SettingsPanelProps) {
  return (
    <div
      style={{
        width: 300,
        flexShrink: 0,
        borderLeft: `1px solid ${theme.colors.border}`,
        background: theme.colors.surface,
        padding: theme.spacing.md,
        overflowY: "auto",
      }}
    >
      <h3 style={{ ...theme.typography.h3, color: theme.colors.textSecondary, margin: "0 0 12px 0" }}>Settings</h3>

      {!node && (
        <p style={{ fontSize: 12, color: theme.colors.textMuted }}>Select a node on the canvas to edit its settings.</p>
      )}

      {node && schemaLoading && <p style={{ fontSize: 12, color: theme.colors.textMuted }}>Loading schema…</p>}

      {node && !schemaLoading && schema && (
        <>
          {node.type === "trigger" && (
            <TriggerSettings
              theme={theme}
              data={node.data as TriggerNodeData}
              schema={schema}
              onChange={(data) => onChange(node.id, data)}
            />
          )}
          {node.type === "condition" && (
            <ConditionSettings
              theme={theme}
              data={node.data as ConditionNodeData}
              schema={schema}
              onChange={(data) => onChange(node.id, data)}
            />
          )}
          {node.type === "action" && (
            <ActionSettings
              theme={theme}
              data={node.data as ActionNodeData}
              schema={schema}
              onChange={(data) => onChange(node.id, data)}
            />
          )}
          {node.type === "logic" && (
            <LogicSettings theme={theme} data={node.data as LogicNodeData} onChange={(data) => onChange(node.id, data)} />
          )}
          {node.type === "delay" && (
            <p style={{ fontSize: 12, color: theme.colors.textMuted }}>
              Delay nodes aren't evaluated by the engine yet — this node won't run until a later phase.
            </p>
          )}

          <button
            type="button"
            onClick={() => onDeleteNode(node.id)}
            style={{
              marginTop: 20,
              display: "flex",
              alignItems: "center",
              gap: 6,
              padding: "8px 10px",
              width: "100%",
              justifyContent: "center",
              borderRadius: theme.radius.sm,
              border: `1px solid ${theme.colors.danger}`,
              background: "transparent",
              color: theme.colors.danger,
              cursor: "pointer",
              fontSize: 12,
            }}
          >
            <Trash2 size={14} /> Delete node
          </button>
        </>
      )}
    </div>
  );
}

// ── Trigger ──────────────────────────────────────────────────────────────────

function TriggerSettings({
  theme,
  data,
  schema,
  onChange,
}: {
  theme: ThemeType;
  data: TriggerNodeData;
  schema: RuleSchemaResponse;
  onChange: (data: TriggerNodeData) => void;
}) {
  const selectedEvent = schema.event_types.find((et) => et.type === data.event);

  return (
    <div style={fieldGroupStyle(theme)}>
      <label style={labelStyle(theme)}>Event</label>
      <select value={data.event} onChange={(e) => onChange({ event: e.target.value })} style={selectStyle(theme)}>
        <option value="">Select an event…</option>
        {schema.event_types.map((et) => (
          <option key={et.type} value={et.type} disabled={!et.live}>
            {et.type}
            {!et.live ? " (not active yet)" : ""}
          </option>
        ))}
      </select>
      {selectedEvent?.description && (
        <p style={{ fontSize: 11, color: theme.colors.textMuted, marginTop: 6 }}>{selectedEvent.description}</p>
      )}
      <p style={{ fontSize: 11, color: theme.colors.textMuted, marginTop: 6 }}>
        Events marked "not active yet" have no live source wired to them, so a rule using one will never fire.
      </p>
    </div>
  );
}

// ── Logic ────────────────────────────────────────────────────────────────────

const LOGIC_MODES: { value: "and" | "or" | "not"; label: string; hint: string }[] = [
  { value: "and", label: "AND", hint: "True only when every connected input is true. Needs at least 2 inputs." },
  { value: "or", label: "OR", hint: "True when any connected input is true. Needs at least 2 inputs." },
  { value: "not", label: "NOT", hint: "Inverts its single input. Needs exactly 1 input." },
];

function LogicSettings({
  theme,
  data,
  onChange,
}: {
  theme: ThemeType;
  data: LogicNodeData;
  onChange: (data: LogicNodeData) => void;
}) {
  const mode = LOGIC_MODES.find((m) => m.value === data.op);
  return (
    <div style={fieldGroupStyle(theme)}>
      <label style={labelStyle(theme)}>Mode</label>
      <select
        value={data.op}
        onChange={(e) => onChange({ ...data, op: e.target.value as LogicNodeData["op"] })}
        style={selectStyle(theme)}
      >
        <option value="">Select mode…</option>
        {LOGIC_MODES.map((m) => (
          <option key={m.value} value={m.value}>
            {m.label}
          </option>
        ))}
      </select>
      {mode && <p style={{ fontSize: 11, color: theme.colors.textMuted, marginTop: 6 }}>{mode.hint}</p>}
      <p style={{ fontSize: 11, color: theme.colors.textMuted, marginTop: 6 }}>
        Connect each input from a condition's (or another logic node's) true or false output; the handle you pick
        decides what counts as that input being true. Inputs that were never reached or that errored count as false.
        Use the TRUE / FALSE outputs to continue the rule.
      </p>
    </div>
  );
}

// ── Condition ────────────────────────────────────────────────────────────────

function ConditionSettings({
  theme,
  data,
  schema,
  onChange,
}: {
  theme: ThemeType;
  data: ConditionNodeData;
  schema: RuleSchemaResponse;
  onChange: (data: ConditionNodeData) => void;
}) {
  const selectedField: FieldSchemaEntry | undefined = schema.fields.find((f) => f.path === data.field);

  return (
    <>
      <div style={fieldGroupStyle(theme)}>
        <label style={labelStyle(theme)}>Field</label>
        <select value={data.field} onChange={(e) => onChange({ ...data, field: e.target.value })} style={selectStyle(theme)}>
          <option value="">Select field…</option>
          {data.field && !selectedField && (
            // A saved rule may use a field this event no longer offers (e.g. one that
            // real events never carried). Keep it selectable so the rule still opens.
            <option value={data.field}>{data.field} (not offered for this event)</option>
          )}
          {schema.fields.map((f) => (
            <option key={f.path} value={f.path}>
              {f.label} ({f.path})
            </option>
          ))}
        </select>
      </div>

      <div style={fieldGroupStyle(theme)}>
        <label style={labelStyle(theme)}>Operator</label>
        <select
          value={data.op}
          onChange={(e) => onChange({ ...data, op: e.target.value as ConditionNodeData["op"] })}
          style={selectStyle(theme)}
        >
          <option value="">Select operator…</option>
          {schema.operators.map((op) => (
            <option key={op} value={op}>
              {op}
            </option>
          ))}
        </select>
      </div>

      <div style={fieldGroupStyle(theme)}>
        <label style={labelStyle(theme)}>Value</label>
        <ValueInput
          theme={theme}
          value={data.value}
          operator={data.op}
          fieldPath={data.field}
          fieldType={selectedField?.type}
          availableFields={schema.fields}
          buildings={schema.buildings}
          devices={schema.devices}
          onChange={(value) => onChange({ ...data, value })}
        />
      </div>
    </>
  );
}

// ── Action ───────────────────────────────────────────────────────────────────

function ActionSettings({
  theme,
  data,
  schema,
  onChange,
}: {
  theme: ThemeType;
  data: ActionNodeData;
  schema: RuleSchemaResponse;
  onChange: (data: ActionNodeData) => void;
}) {
  const actionSchema = schema.actions.find((a) => a.type === data.type);

  return (
    <>
      <div style={fieldGroupStyle(theme)}>
        <label style={labelStyle(theme)}>Action type</label>
        <select
          value={data.type}
          onChange={(e) => onChange(defaultActionData(e.target.value))}
          style={selectStyle(theme)}
        >
          <option value="">Select action…</option>
          {schema.actions.map((a) => (
            <option key={a.type} value={a.type}>
              {a.label}
            </option>
          ))}
        </select>
        {actionSchema && (
          <p style={{ fontSize: 11, color: theme.colors.textMuted, marginTop: 6 }}>
            Required: {actionSchema.params.join(", ")}
          </p>
        )}
        {actionSchema?.description && (
          <p style={{ fontSize: 11, color: theme.colors.textMuted, marginTop: 6 }}>{actionSchema.description}</p>
        )}
      </div>

      {/*
       * GenericActionData's `type` field is a plain `string`, so it
       * structurally overlaps every specific literal below — TS can't rule
       * it out from `data.type === "..."` narrowing alone. The Extract<>
       * casts are safe because nodeDefaults.ts guarantees the shape always
       * matches `type` at construction time.
       */}
      {data.type === "create_alert" && (
        <CreateAlertFields
          theme={theme}
          data={data as Extract<ActionNodeData, { type: "create_alert" }>}
          fields={schema.fields}
          onChange={onChange}
        />
      )}
      {data.type === "notify" && (
        <NotifyFields
          theme={theme}
          data={data as Extract<ActionNodeData, { type: "notify" }>}
          fields={schema.fields}
          onChange={onChange}
        />
      )}
      {data.type === "attach_sop" && (
        <AttachSopFields
          theme={theme}
          data={data as Extract<ActionNodeData, { type: "attach_sop" }>}
          sops={schema.sops}
          onChange={onChange}
        />
      )}
    </>
  );
}

function TemplateTextField({
  theme,
  label,
  value,
  fields,
  onChange,
}: {
  theme: ThemeType;
  label: string;
  value: string;
  fields: FieldSchemaEntry[];
  onChange: (v: string) => void;
}) {
  const { inputRef, insert, markTouched } = useCursorInsert(value, onChange);
  return (
    <div style={fieldGroupStyle(theme)}>
      <label style={labelStyle(theme)}>{label}</label>
      <input
        ref={inputRef}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onFocus={markTouched}
        onSelect={markTouched}
        style={inputStyle(theme)}
      />
      <TemplateFieldChips theme={theme} fields={fields} onInsert={insert} />
    </div>
  );
}

function CreateAlertFields({
  theme,
  data,
  fields,
  onChange,
}: {
  theme: ThemeType;
  data: Extract<ActionNodeData, { type: "create_alert" }>;
  fields: FieldSchemaEntry[];
  onChange: (data: ActionNodeData) => void;
}) {
  return (
    <>
      <div style={fieldGroupStyle(theme)}>
        <label style={labelStyle(theme)}>Severity</label>
        <select value={data.severity} onChange={(e) => onChange({ ...data, severity: e.target.value })} style={selectStyle(theme)}>
          {["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>
      <TemplateTextField theme={theme} label="Title" value={data.title} fields={fields} onChange={(v) => onChange({ ...data, title: v })} />
      <TemplateTextField
        theme={theme}
        label="Message (optional)"
        value={data.message ?? ""}
        fields={fields}
        onChange={(v) => onChange({ ...data, message: v })}
      />
    </>
  );
}

function NotifyFields({
  theme,
  data,
  fields,
  onChange,
}: {
  theme: ThemeType;
  data: Extract<ActionNodeData, { type: "notify" }>;
  fields: FieldSchemaEntry[];
  onChange: (data: ActionNodeData) => void;
}) {
  return (
    <>
      <TemplateTextField theme={theme} label="Message" value={data.message} fields={fields} onChange={(v) => onChange({ ...data, message: v })} />
      <TemplateTextField
        theme={theme}
        label="Title (optional)"
        value={data.title ?? ""}
        fields={fields}
        onChange={(v) => onChange({ ...data, title: v })}
      />
      <div style={fieldGroupStyle(theme)}>
        <label style={labelStyle(theme)}>Severity (optional)</label>
        <select
          value={data.severity ?? ""}
          onChange={(e) => onChange({ ...data, severity: e.target.value || undefined })}
          style={selectStyle(theme)}
        >
          <option value="">(default: LOW)</option>
          {["LOW", "MEDIUM", "HIGH", "CRITICAL"].map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: theme.colors.textPrimary, cursor: "pointer" }}>
        <input
          type="checkbox"
          checked={data.requires_ack ?? true}
          onChange={(e) => onChange({ ...data, requires_ack: e.target.checked })}
        />
        Requires acknowledgement
      </label>
    </>
  );
}

function AttachSopFields({
  theme,
  data,
  sops,
  onChange,
}: {
  theme: ThemeType;
  data: Extract<ActionNodeData, { type: "attach_sop" }>;
  sops: RuleSchemaResponse["sops"];
  onChange: (data: ActionNodeData) => void;
}) {
  return (
    <div style={fieldGroupStyle(theme)}>
      <label style={labelStyle(theme)}>SOP</label>
      <select value={data.sop_code} onChange={(e) => onChange({ ...data, sop_code: e.target.value })} style={selectStyle(theme)}>
        <option value="">Select SOP…</option>
        {sops.map((s) => (
          <option key={s.code} value={s.code}>
            {s.name}
          </option>
        ))}
      </select>
      <p style={{ fontSize: 11, color: theme.colors.textMuted, marginTop: 6 }}>
        Needs a "Create Alert" before it on every path — this launches the SOP on the alert it creates. The SOP
        workflow only allows that on an acknowledged alert, so the alert is acknowledged first (and then no longer
        shows as a map pop-up).
      </p>
    </div>
  );
}
