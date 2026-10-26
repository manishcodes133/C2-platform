import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getAuditFilterOptions, listAuditLogs } from "../../../api/auditLogs";
import type { AuditFilterOptions, AuditFilters, AuditLogPage } from "../../../types/auditLog";
import { errorMessage, queryFromFilters } from "./filterState";

interface State {
  data: AuditLogPage | null;
  loading: boolean;
  error: string | null;
  forbidden: boolean;
  updatedAt: Date | null;
}

/** Loads one page for the applied (URL) filters. Re-runs when they change or
 * when `reload()` is called; a newer request cancels any older one in flight. */
export function useAuditLogs(filters: AuditFilters, page: number, pageSize: number) {
  const [state, setState] = useState<State>({ data: null, loading: true, error: null, forbidden: false, updatedAt: null });
  const [tick, setTick] = useState(0);
  const controller = useRef<AbortController | null>(null);
  const query = useMemo(() => queryFromFilters(filters), [filters]);

  useEffect(() => {
    controller.current?.abort();
    const ctrl = new AbortController();
    controller.current = ctrl;
    setState((prev) => ({ ...prev, loading: true, error: null, forbidden: false }));
    listAuditLogs({ ...query, page, page_size: pageSize }, ctrl.signal)
      .then((res) => {
        if (ctrl.signal.aborted) return;
        setState({ data: res.data, loading: false, error: null, forbidden: false, updatedAt: new Date() });
      })
      .catch((err: unknown) => {
        if (ctrl.signal.aborted || (err as { code?: string })?.code === "ERR_CANCELED") return;
        const { text, forbidden } = errorMessage(err);
        setState((prev) => ({ ...prev, data: forbidden ? null : prev.data, loading: false, error: text, forbidden }));
      });
    return () => ctrl.abort();
  }, [query, page, pageSize, tick]);

  const reload = useCallback(() => setTick((n) => n + 1), []);
  return { ...state, reload };
}

/** Dropdown options for action / resource type. Failure is non-fatal: the
 * dropdowns just stay empty (the page itself reports the real error). */
export function useAuditFilterOptions() {
  const [options, setOptions] = useState<AuditFilterOptions>({ actions: [], resource_types: [] });
  useEffect(() => {
    let cancelled = false;
    getAuditFilterOptions()
      .then((res) => {
        if (!cancelled) setOptions(res.data);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  return options;
}
