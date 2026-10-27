import { Plus } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useState } from "react";
import toast from "react-hot-toast";
import { useTheme } from "../../context/ThemeContext";
import RulesTable from "./RulesList/RulesTable";
import { useRulesListData } from "./RulesList/useRulesListData";

export default function RulesListPage() {
  const { theme } = useTheme();
  const navigate = useNavigate();
  const { rules, loading, error, toggleEnabled, removeRule, duplicateRule, extractErrorMessage } = useRulesListData();
  const [busyRuleId, setBusyRuleId] = useState<string | null>(null);

  const handleToggleEnabled = async (ruleId: string, enabled: boolean) => {
    setBusyRuleId(ruleId);
    try {
      await toggleEnabled(ruleId, enabled);
      toast.success(enabled ? "Rule enabled." : "Rule disabled.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to update rule."));
    } finally {
      setBusyRuleId(null);
    }
  };

  const handleDuplicate = async (ruleId: string) => {
    setBusyRuleId(ruleId);
    try {
      await duplicateRule(ruleId);
      toast.success("Rule duplicated as a disabled draft.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to duplicate rule."));
    } finally {
      setBusyRuleId(null);
    }
  };

  const handleDelete = async (ruleId: string, name: string) => {
    const confirmed = window.confirm(`Delete rule "${name}"? This cannot be undone.`);
    if (!confirmed) return;
    setBusyRuleId(ruleId);
    try {
      await removeRule(ruleId);
      toast.success("Rule deleted.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Failed to delete rule."));
    } finally {
      setBusyRuleId(null);
    }
  };

  return (
    <div style={{ padding: theme.spacing.xl, maxWidth: 1200, margin: "0 auto" }}>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: theme.spacing.lg,
        }}
      >
        <div>
          <h1 style={{ ...theme.typography.h1, color: theme.colors.textPrimary, margin: 0 }}>Rule Engine</h1>
          <p style={{ color: theme.colors.textSecondary, marginTop: 6 }}>
            Automation rules: trigger → condition → action.
          </p>
        </div>
        <button
          type="button"
          onClick={() => navigate("/admin/rule-builder")}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "10px 18px",
            borderRadius: theme.radius.md,
            border: `1px solid ${theme.colors.primary}`,
            background: "rgba(0,229,255,0.08)",
            color: theme.colors.primary,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          <Plus size={16} /> New Rule
        </button>
      </div>

      {error && (
        <div
          style={{
            padding: 12,
            marginBottom: theme.spacing.md,
            borderRadius: theme.radius.md,
            border: `1px solid ${theme.colors.danger}`,
            color: theme.colors.danger,
            background: "rgba(255,59,59,0.08)",
          }}
        >
          {error}
        </div>
      )}

      {loading ? (
        <div style={{ padding: 40, textAlign: "center", color: theme.colors.textSecondary }}>Loading rules…</div>
      ) : (
        <RulesTable
          theme={theme}
          rules={rules}
          busyRuleId={busyRuleId}
          onEdit={(ruleId) => navigate(`/admin/rule-builder/${ruleId}`)}
          onDuplicate={handleDuplicate}
          onDelete={handleDelete}
          onToggleEnabled={handleToggleEnabled}
        />
      )}
    </div>
  );
}
