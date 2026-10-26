import type {
  ActionNodeData,
  ConditionNodeData,
  DelayNodeData,
  LogicNodeData,
  TriggerNodeData,
} from "../../../types/ruleEngine";

export function defaultTriggerData(): TriggerNodeData {
  return { event: "" };
}

export function defaultConditionData(): ConditionNodeData {
  return { field: "", op: "", value: { mode: "literal", value: "" } };
}

export function defaultActionData(actionType: string): ActionNodeData {
  switch (actionType) {
    case "create_alert":
      return { type: "create_alert", severity: "MEDIUM", title: "" };
    case "notify":
      return { type: "notify", message: "" };
    case "attach_sop":
      return { type: "attach_sop", sop_code: "" };
    default:
      return { type: actionType };
  }
}

export function defaultLogicData(): LogicNodeData {
  return { op: "and" };
}

// Not buildable yet (the palette entry is disabled) — kept so a loaded rule
// containing a delay node still has a sane default to fall back to.

export function defaultDelayData(): DelayNodeData {
  return { seconds: 0 };
}
