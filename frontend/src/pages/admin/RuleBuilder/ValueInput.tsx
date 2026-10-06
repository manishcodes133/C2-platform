import type { ThemeType } from "../../../theme";
import type {
  BuildingOption,
  DeviceOption,
  DynamicValue,
  FieldSchemaEntry,
  Operator,
  ValueMode,
} from "../../../types/ruleEngine";
import { inputStyle, selectStyle } from "./formStyles";
import TemplateFieldChips, { useCursorInsert } from "./TemplateFieldChips";

interface ValueInputProps {
  theme: ThemeType;
  value: DynamicValue;
  operator: Operator | "";
  fieldPath: string;
  fieldType?: string;
  availableFields: FieldSchemaEntry[];
  buildings: BuildingOption[];
  devices: DeviceOption[];
  onChange: (next: DynamicValue) => void;
}

const MODES: { mode: ValueMode; label: string }[] = [
  { mode: "literal", label: "Fixed" },
  { mode: "field", label: "Field" },
  { mode: "template", label: "Template" },
];

export default function ValueInput({
  theme,
  value,
  operator,
  fieldPath,
  fieldType,
  availableFields,
  buildings,
  devices,
  onChange,
}: ValueInputProps) {
  const templateText = value.mode === "template" ? value.value : "";
  const templateInput = useCursorInsert(templateText, (next) => onChange({ mode: "template", value: next }));

  const setMode = (mode: ValueMode) => {
    if (mode === value.mode) return;
    if (mode === "literal") onChange({ mode: "literal", value: "" });
    else if (mode === "field") onChange({ mode: "field", ref: "" });
    else onChange({ mode: "template", value: "" });
  };

  return (
    <div>
      <div style={{ display: "flex", gap: 4, marginBottom: 6 }}>
        {MODES.map(({ mode, label }) => (
          <button
            key={mode}
            type="button"
            onClick={() => setMode(mode)}
            style={{
              flex: 1,
              padding: "4px 6px",
              fontSize: 11,
              borderRadius: theme.radius.sm,
              border: `1px solid ${value.mode === mode ? theme.colors.primary : theme.colors.border}`,
              background: value.mode === mode ? "rgba(0,229,255,0.1)" : "transparent",
              color: value.mode === mode ? theme.colors.primary : theme.colors.textSecondary,
              cursor: "pointer",
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {value.mode === "literal" && (
        <LiteralInput
          theme={theme}
          operator={operator}
          fieldPath={fieldPath}
          fieldType={fieldType}
          buildings={buildings}
          devices={devices}
          value={value.value}
          onChange={(v) => onChange({ mode: "literal", value: v })}
        />
      )}

      {value.mode === "field" && (
        <select
          value={value.ref}
          onChange={(e) => onChange({ mode: "field", ref: e.target.value })}
          style={selectStyle(theme)}
        >
          <option value="">Select field…</option>
          {availableFields.map((f) => (
            <option key={f.path} value={f.path}>
              {f.label} ({f.path})
            </option>
          ))}
        </select>
      )}

      {value.mode === "template" && (
        <div>
          <input
            ref={templateInput.inputRef}
            type="text"
            value={value.value}
            onChange={(e) => onChange({ mode: "template", value: e.target.value })}
            onFocus={templateInput.markTouched}
            onSelect={templateInput.markTouched}
            placeholder="{{ building.name }}"
            style={inputStyle(theme)}
          />
          <TemplateFieldChips theme={theme} fields={availableFields} onInsert={templateInput.insert} />
        </div>
      )}
    </div>
  );
}

interface LiteralInputProps {
  theme: ThemeType;
  operator: Operator | "";
  fieldPath: string;
  fieldType?: string;
  buildings: BuildingOption[];
  devices: DeviceOption[];
  value: unknown;
  onChange: (v: unknown) => void;
}

function LiteralInput({ theme, operator, fieldPath, fieldType, buildings, devices, value, onChange }: LiteralInputProps) {
  // A picker beats free-typed UUIDs whenever the schema
  // actually has the option list for this exact field.
  if (fieldPath === "building.id" && (operator === "eq" || operator === "ne")) {
    const strVal = typeof value === "string" ? value : "";
    return (
      <select value={strVal} onChange={(e) => onChange(e.target.value)} style={selectStyle(theme)}>
        <option value="">Select building…</option>
        {buildings.map((b) => (
          <option key={b.id} value={b.id}>
            {b.name}
          </option>
        ))}
      </select>
    );
  }

  if (fieldPath === "device.id" && (operator === "eq" || operator === "ne")) {
    const strVal = typeof value === "string" ? value : "";
    return (
      <select value={strVal} onChange={(e) => onChange(e.target.value)} style={selectStyle(theme)}>
        <option value="">Select device…</option>
        {devices.map((d) => (
          <option key={d.id} value={d.id}>
            {d.name}
          </option>
        ))}
      </select>
    );
  }

  if (operator === "exists") {
    const boolVal = value === true;
    return (
      <select value={boolVal ? "true" : "false"} onChange={(e) => onChange(e.target.value === "true")} style={selectStyle(theme)}>
        <option value="true">Field exists</option>
        <option value="false">Field does not exist</option>
      </select>
    );
  }

  if (operator === "between") {
    const arr = Array.isArray(value) ? (value as unknown[]) : [undefined, undefined];
    const low = typeof arr[0] === "number" ? arr[0] : "";
    const high = typeof arr[1] === "number" ? arr[1] : "";
    return (
      <div style={{ display: "flex", gap: 6 }}>
        <input
          type="number"
          value={low}
          onChange={(e) => onChange([e.target.value === "" ? undefined : Number(e.target.value), arr[1]])}
          placeholder="min"
          style={inputStyle(theme)}
        />
        <input
          type="number"
          value={high}
          onChange={(e) => onChange([arr[0], e.target.value === "" ? undefined : Number(e.target.value)])}
          placeholder="max"
          style={inputStyle(theme)}
        />
      </div>
    );
  }

  if (operator === "in" || operator === "not_in") {
    const arr = Array.isArray(value) ? (value as unknown[]) : [];
    return (
      <input
        type="text"
        value={arr.map((v) => String(v)).join(", ")}
        onChange={(e) =>
          onChange(
            e.target.value
              .split(",")
              .map((s) => s.trim())
              .filter((s) => s.length > 0)
          )
        }
        placeholder="value1, value2, value3"
        style={inputStyle(theme)}
      />
    );
  }

  if (fieldType === "number") {
    const numVal = typeof value === "number" ? value : "";
    return (
      <input
        type="number"
        value={numVal}
        onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))}
        style={inputStyle(theme)}
      />
    );
  }

  if (fieldType === "boolean") {
    const boolVal = value === true;
    return (
      <select value={boolVal ? "true" : "false"} onChange={(e) => onChange(e.target.value === "true")} style={selectStyle(theme)}>
        <option value="true">True</option>
        <option value="false">False</option>
      </select>
    );
  }

  const strVal = typeof value === "string" ? value : value === undefined || value === null ? "" : String(value);
  return <input type="text" value={strVal} onChange={(e) => onChange(e.target.value)} style={inputStyle(theme)} />;
}
