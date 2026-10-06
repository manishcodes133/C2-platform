import toast from "react-hot-toast";
import { SEVERITY_COLOR, normalizeSeverity } from "./utils";

export interface RuleAlertToastInput {
  alertId: string | null;
  title: string;
  message: string | null;
  severity: string;
}

/** The same notify can reach a tab twice (e.g. reconnect replays); show it once. */
const DEDUPE_WINDOW_MS = 10_000;
const recent = new Map<string, number>();

export const ruleAlertToastKey = (a: RuleAlertToastInput): string =>
  `${a.alertId ?? ""}|${a.title}|${a.message ?? ""}`;

/** True when this exact notification was already shown within the window. */
export const isDuplicateRuleAlert = (a: RuleAlertToastInput, now = Date.now()): boolean => {
  for (const [key, at] of recent) if (now - at > DEDUPE_WINDOW_MS) recent.delete(key);
  const key = ruleAlertToastKey(a);
  if (recent.has(key)) return true;
  recent.set(key, now);
  return false;
};

/** Toast for a rule's "notify" action. Shown for every severity; never opens a map pop-up. */
export const showRuleAlertToast = (a: RuleAlertToastInput): void => {
  if (isDuplicateRuleAlert(a)) return;
  const severity = normalizeSeverity(a.severity);
  const color = SEVERITY_COLOR[severity];
  const text = a.message ? `${a.title}\n${a.message}` : a.title;
  toast(`${severity}: ${text}`, {
    duration: severity === "CRITICAL" || severity === "HIGH" ? 10_000 : 6_000,
    style: {
      borderLeft: `6px solid ${color}`,
      whiteSpace: "pre-line",
      maxWidth: 420,
    },
  });
};
