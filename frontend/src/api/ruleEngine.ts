import api from "./axios";
import type {
  GraphValidationResult,
  RuleCreateRequest,
  RuleEnabledUpdateRequest,
  RuleExecutionLogPage,
  RuleGraph,
  RuleListItem,
  RuleLogsQuery,
  RuleRead,
  RuleSchemaResponse,
  RuleTestRequest,
  RuleTestResponse,
  RuleUpdateRequest,
  RuleVersionRead,
} from "../types/ruleEngine";

/**
 * Rule Engine API client.
 *
 * Backed by the FastAPI module at /api/rules. Response fields are
 * snake_case on the wire (no camelCase alias on the backend models) — these
 * types mirror that directly, same convention as frontend/api/vmsConfig.ts.
 */

export const listRules = (params?: { enabled?: boolean; triggerEvent?: string }) =>
  api.get<RuleListItem[]>("/api/rules", {
    params: {
      enabled: params?.enabled,
      trigger_event: params?.triggerEvent,
    },
  });

export const getRule = (ruleId: string) => api.get<RuleRead>(`/api/rules/${ruleId}`);

export const createRule = (data: RuleCreateRequest) => api.post<RuleRead>("/api/rules", data);

export const updateRule = (ruleId: string, data: RuleUpdateRequest) =>
  api.put<RuleRead>(`/api/rules/${ruleId}`, data);

export const setRuleEnabled = (ruleId: string, data: RuleEnabledUpdateRequest) =>
  api.patch<RuleRead>(`/api/rules/${ruleId}/enabled`, data);

export const deleteRule = (ruleId: string) => api.delete(`/api/rules/${ruleId}`);

export const validateRuleGraph = (graph: RuleGraph) =>
  api.post<GraphValidationResult>("/api/rules/validate", graph);

export const getRuleSchema = (eventType?: string) =>
  api.get<RuleSchemaResponse>("/api/rules/schema", {
    params: eventType ? { event: eventType } : undefined,
  });

export const testRule = (ruleId: string, data: RuleTestRequest) =>
  api.post<RuleTestResponse>(`/api/rules/${ruleId}/test`, data);

export const listRuleVersions = (ruleId: string) =>
  api.get<RuleVersionRead[]>(`/api/rules/${ruleId}/versions`);

export const restoreRuleVersion = (ruleId: string, version: number) =>
  api.post<RuleRead>(`/api/rules/${ruleId}/versions/${version}/restore`);

export const listRuleLogs = (ruleId: string, query?: RuleLogsQuery) =>
  api.get<RuleExecutionLogPage>(`/api/rules/${ruleId}/logs`, {
    params: {
      limit: query?.limit,
      offset: query?.offset,
      matched: query?.matched,
      has_error: query?.hasError,
      start: query?.start,
      end: query?.end,
    },
  });
