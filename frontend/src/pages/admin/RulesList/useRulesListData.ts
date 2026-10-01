import { useCallback, useEffect, useState } from "react";
import { createRule, deleteRule, getRule, listRules, setRuleEnabled } from "../../../api/ruleEngine";
import type { RuleListItem, RuleRead } from "../../../types/ruleEngine";

function extractErrorMessage(err: unknown, fallback: string): string {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  if (typeof detail === "string") return detail;
  if (detail && typeof detail === "object" && "message" in detail && typeof (detail as { message: unknown }).message === "string") {
    return (detail as { message: string }).message;
  }
  return (err as { message?: string })?.message || fallback;
}

export function useRulesListData() {
  const [rules, setRules] = useState<RuleListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadRules = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await listRules();
      setRules(res.data);
    } catch (err) {
      setError(extractErrorMessage(err, "Failed to load rules."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadRules();
  }, [loadRules]);

  const toggleEnabled = useCallback(
    async (ruleId: string, enabled: boolean) => {
      await setRuleEnabled(ruleId, { enabled });
      await loadRules();
    },
    [loadRules]
  );

  const removeRule = useCallback(
    async (ruleId: string) => {
      await deleteRule(ruleId);
      await loadRules();
    },
    [loadRules]
  );

  const duplicateRule = useCallback(
    async (ruleId: string) => {
      const res = await getRule(ruleId);
      const original: RuleRead = res.data;
      await createRule({
        name: `${original.name} (Copy)`,
        description: original.description ?? undefined,
        graph: original.graph,
        priority: original.priority,
        cooldown_seconds: original.cooldown_seconds,
        enabled: false,
      });
      await loadRules();
    },
    [loadRules]
  );

  return { rules, loading, error, loadRules, toggleEnabled, removeRule, duplicateRule, extractErrorMessage };
}
