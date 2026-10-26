import { History, RotateCcw, X } from "lucide-react";
import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { listRuleVersions, restoreRuleVersion } from "../../../api/ruleEngine";
import type { ThemeType } from "../../../theme";
import { extractErrorMessage } from "./errorMessage";
import type { RuleVersionRead } from "../../../types/ruleEngine";

interface HistoryViewProps {
  theme: ThemeType;
  ruleId: string;
  currentVersion: number | null;
  onRestored: () => void;
}

export default function HistoryView({ theme, ruleId, currentVersion, onRestored }: HistoryViewProps) {
  const [versions, setVersions] = useState<RuleVersionRead[]>([]);
  const [loading, setLoading] = useState(true);
  const [viewing, setViewing] = useState<RuleVersionRead | null>(null);
  const [restoring, setRestoring] = useState<number | null>(null);

  const load = async () => {
    setLoading(true);
    try {
      const res = await listRuleVersions(ruleId);
      setVersions(res.data);
    } catch {
      toast.error("Failed to load version history.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ruleId]);

  const handleRestore = async (version: number) => {
    const confirmed = window.confirm(
      `Restore version ${version}? This creates a new version from it — nothing is deleted.`
    );
    if (!confirmed) return;
    setRestoring(version);
    try {
      await restoreRuleVersion(ruleId, version);
      toast.success(`Restored version ${version} as a new version.`);
      setViewing(null);
      await load();
      onRestored();
    } catch (err) {
      // A rejected restore (an enabled rule can't take an invalid version) says why.
      toast.error(extractErrorMessage(err, "Failed to restore version."));
    } finally {
      setRestoring(null);
    }
  };

  return (
    <div style={{ padding: theme.spacing.lg, maxWidth: 900, margin: "0 auto", display: "flex", gap: 24 }}>
      <div style={{ flex: 1 }}>
        <h3 style={{ ...theme.typography.h3, color: theme.colors.textSecondary, margin: "0 0 12px 0" }}>
          Version history
        </h3>

        {loading ? (
          <div style={{ padding: 40, textAlign: "center", color: theme.colors.textSecondary }}>Loading…</div>
        ) : versions.length === 0 ? (
          <div
            style={{
              padding: 40,
              textAlign: "center",
              color: theme.colors.textSecondary,
              border: `1px dashed ${theme.colors.border}`,
              borderRadius: theme.radius.lg,
            }}
          >
            No past versions yet — this rule hasn't been edited since it was created.
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {versions.map((v) => (
              <div
                key={v.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "10px 12px",
                  borderRadius: theme.radius.md,
                  border: `1px solid ${theme.colors.border}`,
                  background: theme.colors.surface,
                }}
              >
                <History size={14} color={theme.colors.textSecondary} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontSize: 13, color: theme.colors.textPrimary, fontWeight: 600 }}>
                    Version {v.version}
                    {currentVersion != null && v.version === currentVersion && (
                      <span style={{ fontSize: 10, color: theme.colors.textMuted, marginLeft: 8 }}>(current live version)</span>
                    )}
                  </div>
                  <div style={{ fontSize: 11, color: theme.colors.textMuted }}>{new Date(v.changed_at).toLocaleString()}</div>
                </div>
                <button
                  type="button"
                  onClick={() => setViewing(v)}
                  style={{
                    padding: "6px 10px",
                    fontSize: 11,
                    borderRadius: theme.radius.sm,
                    border: `1px solid ${theme.colors.border}`,
                    background: "transparent",
                    color: theme.colors.textPrimary,
                    cursor: "pointer",
                  }}
                >
                  View
                </button>
                <button
                  type="button"
                  disabled={restoring === v.version}
                  onClick={() => handleRestore(v.version)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 4,
                    padding: "6px 10px",
                    fontSize: 11,
                    borderRadius: theme.radius.sm,
                    border: `1px solid ${theme.colors.primary}`,
                    background: "rgba(0,229,255,0.08)",
                    color: theme.colors.primary,
                    cursor: restoring === v.version ? "wait" : "pointer",
                  }}
                >
                  <RotateCcw size={12} /> Restore
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {viewing && (
        <div
          style={{
            width: 360,
            flexShrink: 0,
            border: `1px solid ${theme.colors.border}`,
            borderRadius: theme.radius.lg,
            background: theme.colors.surface,
            padding: theme.spacing.md,
            maxHeight: 600,
            overflowY: "auto",
          }}
        >
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
            <h4 style={{ fontSize: 13, color: theme.colors.textPrimary, margin: 0 }}>Version {viewing.version} (read-only)</h4>
            <button
              type="button"
              onClick={() => setViewing(null)}
              style={{ background: "transparent", border: "none", cursor: "pointer", color: theme.colors.textMuted }}
            >
              <X size={16} />
            </button>
          </div>
          <div style={{ fontSize: 11, color: theme.colors.textMuted, marginBottom: 10 }}>
            Nodes: {viewing.graph.nodes.length} · Edges: {viewing.graph.edges.length}
          </div>
          <pre
            style={{
              margin: 0,
              fontSize: 10,
              fontFamily: "monospace",
              color: theme.colors.textSecondary,
              whiteSpace: "pre-wrap",
              wordBreak: "break-word",
            }}
          >
            {JSON.stringify(viewing.graph, null, 2)}
          </pre>
        </div>
      )}
    </div>
  );
}
