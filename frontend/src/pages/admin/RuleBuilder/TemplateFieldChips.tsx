import type { ThemeType } from "../../../theme";
import type { FieldSchemaEntry } from "../../../types/ruleEngine";

interface TemplateFieldChipsProps {
  theme: ThemeType;
  fields: FieldSchemaEntry[];
  onInsert: (path: string) => void;
}

/** Insertable field chips for template inputs — item 9 of the Phase 4 spec. */
export default function TemplateFieldChips({ theme, fields, onInsert }: TemplateFieldChipsProps) {
  if (fields.length === 0) return null;

  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 6 }}>
      {fields.map((f) => (
        <button
          key={f.path}
          type="button"
          title={`Insert {{ ${f.path} }}`}
          onClick={() => onInsert(f.path)}
          style={{
            fontSize: 10,
            padding: "2px 6px",
            borderRadius: 999,
            border: `1px solid ${theme.colors.border}`,
            background: theme.colors.surfaceAlt,
            color: theme.colors.textSecondary,
            cursor: "pointer",
          }}
        >
          {f.path}
        </button>
      ))}
    </div>
  );
}
