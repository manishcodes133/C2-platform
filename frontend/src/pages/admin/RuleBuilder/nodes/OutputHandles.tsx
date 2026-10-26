import { Handle, Position } from "@xyflow/react";
import type { ThemeType } from "../../../../theme";

/** The TRUE / FALSE output rows shared by Condition and Logic nodes — one row
 * per output so each label sits level with its own handle, inside the node
 * box (no negative offsets to clip or overlap). */
export default function OutputHandles({ theme }: { theme: ThemeType }) {
  return (
    <>
      {(
        [
          { id: "true", label: "TRUE", color: theme.colors.success },
          { id: "false", label: "FALSE", color: theme.colors.danger },
        ] as const
      ).map((out) => (
        <div
          key={out.id}
          style={{
            position: "relative",
            height: 22,
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-end",
            padding: "0 14px 0 12px",
            borderTop: `1px solid ${theme.colors.border}`,
            fontSize: 10,
            fontWeight: 700,
            letterSpacing: "0.4px",
            color: out.color,
          }}
        >
          {out.label}
          <Handle type="source" position={Position.Right} id={out.id} style={{ top: "50%", background: out.color }} />
        </div>
      ))}
    </>
  );
}
