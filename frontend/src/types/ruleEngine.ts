/**
 * Mirrors backend/app/modules/rule_engine/schemas/notify.py — keep both in
 * sync when this shape changes.
 *
 * Field names are snake_case on the wire (the Pydantic model has no
 * camelCase alias generator), matching how this codebase's other WebSocket
 * broadcasts already work — see alertSocket.ts, which consumes
 * `alert_name`/`created_at`/etc. straight off the raw message and maps them
 * into a camelCase TS type itself. Do the same here when a consumer lands;
 * this file documents the wire shape, not a mapped view of it.
 *
 * Pushed by the rule engine's `notify` action over the platform's single
 * shared WebSocket connection (there is no per-channel scoping in this
 * codebase, so consumers must discriminate on `type === "rule_alert"`).
 * Not rendered by any UI yet (alertSocket keeps it out of the legacy alert
 * flow). `cameras` is always empty here: cameras are delivered separately by
 * the map pop-up.
 */

export interface RuleAlertLocation {
  building_id: string | null;
  floor_id: string | null;
  lat: number | null;
  lon: number | null;
  name: string | null;
}

export interface RuleAlertPayload {
  // Set when a create_alert action ran earlier in the same rule walk (the
  // real, persisted alerts.id) — null when notify fired standalone.
  id: string | null;
  title: string;
  message: string | null;
  severity: string;
  event_type: string | null;
}

export interface RuleAlertNotifyMessage {
  type: "rule_alert";
  alert: RuleAlertPayload;
  location: RuleAlertLocation;
  cameras: unknown[];
  requires_ack: boolean;
}

/**
 * ============================================================================
 * Rule graph + API types (the visual rule builder)
 * ============================================================================
 * Mirrors backend/app/modules/rule_engine/schemas/{graph,rule}.py field for
 * field. Wire format is snake_case throughout (no camelCase alias on the
 * backend models) — these types describe the raw JSON, not a mapped view of
 * it, matching how RuleAlertNotifyMessage above already does it.
 *
 * These are pure domain/wire types with no React Flow dependency. The
 * builder page (RuleBuilder/useRuleBuilder.ts) converts between this shape
 * and @xyflow/react's own Node<T>/Edge<T> for canvas rendering — keeping the
 * two concerns (backend wire format vs. canvas library) decoupled.
 */

// ── Dynamic values (condition "value" field) ────────────────────────────────

export type ValueMode = "literal" | "field" | "template";

export interface LiteralValue {
  mode: "literal";
  value: unknown;
}

export interface FieldValue {
  mode: "field";
  ref: string;
}

export interface TemplateValue {
  mode: "template";
  value: string;
}

export type DynamicValue = LiteralValue | FieldValue | TemplateValue;

// ── Operators (mirrors engine.fields.OPERATORS) ─────────────────────────────

export type Operator =
  | "eq"
  | "ne"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "in"
  | "not_in"
  | "contains"
  | "starts_with"
  | "ends_with"
  | "exists"
  | "between";

// ── Node data, per node type ─────────────────────────────────────────────────

export interface TriggerNodeData extends Record<string, unknown> {
  event: string;
}

export interface ConditionNodeData extends Record<string, unknown> {
  field: string;
  op: Operator | "";
  value: DynamicValue;
}

// Logic nodes (AND / OR / NOT) are buildable in the rule builder and evaluated
// by the engine; `op` is "" only while a freshly added node is unconfigured.
// Delay nodes are not supported yet: the shape is defined so a rule saved with
// one (crafted directly against the API) still loads and round-trips instead of
// crashing the canvas.
export interface LogicNodeData extends Record<string, unknown> {
  op: "and" | "or" | "not" | "";
}

export interface DelayNodeData extends Record<string, unknown> {
  seconds: number;
}

// Action param values are plain strings (or numbers/booleans for non-template
// params like requires_ack) rendered through the sandboxed template engine
// unconditionally — unlike condition values, they are never wrapped in a
// DynamicValue. See engine.walker.walk_graph's action branch.
export interface CreateAlertActionData extends Record<string, unknown> {
  type: "create_alert";
  severity: string;
  title: string;
  message?: string;
}

export interface NotifyActionData extends Record<string, unknown> {
  type: "notify";
  message: string;
  severity?: string;
  title?: string;
  requires_ack?: boolean;
}

export interface AttachSopActionData extends Record<string, unknown> {
  type: "attach_sop";
  sop_code: string;
}

// Forward-compat fallback for an action type the schema lists but this
// frontend build predates — keeps the settings panel from crashing on an
// unrecognized action type instead of needing a redeploy in lockstep.
export interface GenericActionData extends Record<string, unknown> {
  type: string;
}

export type ActionNodeData = CreateAlertActionData | NotifyActionData | AttachSopActionData | GenericActionData;

export type RuleNodeData = TriggerNodeData | ConditionNodeData | LogicNodeData | DelayNodeData | ActionNodeData;

// ── Nodes, edges, graph ──────────────────────────────────────────────────────

export type RuleNodeType = "trigger" | "condition" | "logic" | "delay" | "action";

export interface RuleNodePosition {
  x: number;
  y: number;
}

export interface RuleTriggerNode {
  id: string;
  type: "trigger";
  position: RuleNodePosition;
  data: TriggerNodeData;
}

export interface RuleConditionNode {
  id: string;
  type: "condition";
  position: RuleNodePosition;
  data: ConditionNodeData;
}

export interface RuleLogicNode {
  id: string;
  type: "logic";
  position: RuleNodePosition;
  data: LogicNodeData;
}

export interface RuleDelayNode {
  id: string;
  type: "delay";
  position: RuleNodePosition;
  data: DelayNodeData;
}

export interface RuleActionNode {
  id: string;
  type: "action";
  position: RuleNodePosition;
  data: ActionNodeData;
}

export type RuleNode = RuleTriggerNode | RuleConditionNode | RuleLogicNode | RuleDelayNode | RuleActionNode;

export interface RuleEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle?: string | null;
  targetHandle?: string | null;
}

export interface RuleGraph {
  nodes: RuleNode[];
  edges: RuleEdge[];
}

// ── Validation ───────────────────────────────────────────────────────────────

export interface NodeValidationError {
  node_id: string | null;
  message: string;
}

export interface GraphValidationResult {
  valid: boolean;
  errors: NodeValidationError[];
  trigger_event: string | null;
}

// ── Rule CRUD ────────────────────────────────────────────────────────────────

export interface RuleListItem {
  id: string;
  name: string;
  enabled: boolean;
  trigger_event: string;
  priority: number;
  cooldown_seconds: number;
  version: number;
  updated_at: string | null;
}

export interface RuleRead {
  id: string;
  name: string;
  description: string | null;
  enabled: boolean;
  trigger_event: string;
  graph: RuleGraph;
  priority: number;
  cooldown_seconds: number;
  version: number;
  created_by: string | null;
  updated_by: string | null;
  created_at: string;
  updated_at: string | null;
}

export interface RuleCreateRequest {
  name: string;
  description?: string | null;
  graph: RuleGraph;
  priority?: number;
  cooldown_seconds?: number;
  enabled?: boolean;
}

export interface RuleUpdateRequest {
  name?: string;
  description?: string | null;
  graph?: RuleGraph;
  priority?: number;
  cooldown_seconds?: number;
}

export interface RuleEnabledUpdateRequest {
  enabled: boolean;
}

export interface RuleVersionRead {
  id: string;
  rule_id: string;
  version: number;
  graph: RuleGraph;
  changed_by: string | null;
  changed_at: string;
}

export interface RuleExecutionLogRead {
  id: string;
  rule_id: string;
  rule_version: number;
  event_type: string;
  event_ref: string | null;
  matched: boolean;
  path_taken: string[];
  actions_run: unknown[];
  error: string | null;
  duration_ms: number | null;
  executed_at: string;
}

// ── Schema (GET /api/rules/schema) ──────────────────────────────────────────

export interface FieldSchemaEntry {
  path: string;
  label: string;
  type: string;
}

export interface ActionSchemaEntry {
  type: string;
  label: string;
  params: string[];
  description?: string | null;
}

// `live: false` means no verified ingestion hook fires this event yet (see
// engine.fields.LIVE_EVENT_TYPES) — the builder must not let an admin pick
// one of these as the trigger for a new rule.
export interface EventTypeSchemaEntry {
  type: string;
  live: boolean;
  description?: string | null;
}

// id/name pickers — kept intentionally small (id + display name
// only, capped server-side), not full records. See RuleService.get_schema.
export interface BuildingOption {
  id: string;
  name: string;
}

export interface DeviceOption {
  id: string;
  name: string;
}

export interface SopOption {
  code: string;
  name: string;
}

export interface RuleSchemaResponse {
  event_types: EventTypeSchemaEntry[];
  fields: FieldSchemaEntry[];
  operators: string[];
  actions: ActionSchemaEntry[];
  buildings: BuildingOption[];
  devices: DeviceOption[];
  sops: SopOption[];
}

// ── Execution logs (paginated) ──────────────────────────────────────────────

export interface RuleExecutionLogPage {
  items: RuleExecutionLogRead[];
  total: number;
  limit: number;
  offset: number;
}

export interface RuleLogsQuery {
  limit?: number;
  offset?: number;
  matched?: boolean;
  hasError?: boolean;
  start?: string;
  end?: string;
}

// ── Dry-run test panel ────────────────────────────────────────────

export interface NodeExecutionResult {
  node_id: string;
  node_type: string;
  visited: boolean;
  result: unknown;
  error: string | null;
  // Condition nodes only.
  reason: string | null;
  field_value: unknown;
  resolved_value: unknown;
}

export interface ActionRunResult {
  node_id: string;
  type: string;
  params: Record<string, unknown>;
  result: unknown;
  // "ok", or "failed" when the action raised (log rows carry these too).
  status?: string;
  error?: string | null;
}

export interface RuleTestRequest {
  event: {
    id?: string;
    type: string;
    source?: string;
    timestamp?: string;
    building_id?: string | null;
    floor_id?: string | null;
    device_id?: string | null;
    payload?: Record<string, unknown>;
  };
  // Test this graph instead of the saved one — lets the panel dry-run
  // unsaved canvas edits without forcing a Save first.
  graph?: RuleGraph;
  // Dry-run only: pretend these counters (e.g. "stats.access_denied_device_5m")
  // hold these values. Never saved, ignored by live evaluation.
  counters?: Record<string, number>;
}

export interface RuleTestResponse {
  matched: boolean;
  path_taken: string[];
  edges_taken: string[];
  node_results: NodeExecutionResult[];
  actions_would_run: ActionRunResult[];
  error: string | null;
}
