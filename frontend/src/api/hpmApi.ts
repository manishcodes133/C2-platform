import api from "./axios";

/* =========================================================
   HPM (high power microwave) control API
   Mirrors backend/app/routers/hpm_router.py. The HPM is its own asset type and module,
   separate from the jammer.
   ========================================================= */

export type HpmIntent = "SAFE" | "ARMED" | "FIRING";

export type HpmDevice = {
  /** STANDBY, PREHEATING, READY or RUN (RUN = microwaves on). */
  state: string;
  alarm: boolean;
  alarm_code: number;
  mw_ready: boolean;
  enable: boolean;
  hibernate: boolean;
  reference_pct: number;
  monitors: Record<string, number>;
  filament_hours: number;
  power_on_hours: number;
  sw_release: number;
  machine_type: number;
};

export type HpmStatus = {
  hpm_id: string;
  name?: string;
  apu_id?: string | null;
  connected: boolean;
  intent: HpmIntent;
  power_pct?: number;
  firing_s?: number | null;
  max_burst_s?: number;
  /** Fire is allowed only while the mounting APU is tracking and on target. */
  interlock?: { ok: boolean; reasons: string[] };
  device?: HpmDevice | null;
  last_event?: string | null;
  last_error?: string | null;
};

const base = "/hpm";
const enc = encodeURIComponent;

export const hpmApi = {
  status: async (id: string) => (await api.get<HpmStatus>(`${base}/${enc(id)}/status`)).data,
  connect: async (id: string) => (await api.post<HpmStatus>(`${base}/${enc(id)}/connect`)).data,
  disconnect: async (id: string) => (await api.post<HpmStatus>(`${base}/${enc(id)}/disconnect`)).data,
  arm: async (id: string) => (await api.post<HpmStatus>(`${base}/${enc(id)}/arm`)).data,
  disarm: async (id: string) => (await api.post<HpmStatus>(`${base}/${enc(id)}/disarm`)).data,
  fire: async (id: string, powerPct: number) =>
    (await api.post<HpmStatus>(`${base}/${enc(id)}/fire`, { power_pct: powerPct })).data,
  stop: async (id: string) => (await api.post<HpmStatus>(`${base}/${enc(id)}/stop`)).data,
};

/** Operator-facing reason from a refused HPM command. */
export function hpmErrorMessage(err: unknown): string {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  if (detail && typeof detail === "object") {
    const d = detail as { message?: unknown; error?: unknown };
    if (d.message) return String(d.message);
    if (d.error) return String(d.error);
  }
  if (typeof detail === "string") return detail;
  return err instanceof Error ? err.message : "HPM command failed";
}
