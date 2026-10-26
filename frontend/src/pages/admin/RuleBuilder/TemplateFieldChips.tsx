import { useRef } from "react";
import type { ThemeType } from "../../../theme";
import type { FieldSchemaEntry } from "../../../types/ruleEngine";

/** Insert-at-cursor for a controlled text input. Clicking a chip puts
 * `{{ path }}` where the caret was (replacing any selected text) and puts the
 * caret after it; if the box was never focused it appends at the end. */
export function useCursorInsert(value: string, onChange: (next: string) => void) {
  const inputRef = useRef<HTMLInputElement>(null);
  const touched = useRef(false);

  const insert = (path: string) => {
    const text = `{{ ${path} }}`;
    const el = inputRef.current;
    let start = value.length;
    let end = value.length;
    if (el && touched.current && el.selectionStart !== null) {
      start = Math.min(el.selectionStart, value.length);
      end = Math.min(el.selectionEnd ?? start, value.length);
    }
    onChange(value.slice(0, start) + text + value.slice(end));
    const caret = start + text.length;
    window.setTimeout(() => {
      const input = inputRef.current;
      if (input) {
        input.focus();
        input.setSelectionRange(caret, caret);
      }
    }, 0);
  };

  const markTouched = () => {
    touched.current = true;
  };

  return { inputRef, insert, markTouched };
}

interface TemplateFieldChipsProps {
  theme: ThemeType;
  fields: FieldSchemaEntry[];
  onInsert: (path: string) => void;
}

/** Insertable field chips for template inputs. */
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
