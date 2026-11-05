import api from "./axios";

/* =========================================================
   DUAL-AXIS APU (AZIMUTH + ELEVATION) CONTROLLER TYPES
   Mirrors backend/app/routers/dual_axis_apu_router.py
   ========================================================= */

export type DualApuSequenceStep = {
  az_speed: number;
  az_target: number | null;
  el_speed: number;
  el_target: number | null;
};

export type DualApuStatus = {
  az: number;
  el: number;
  az_limit: boolean;
  el_limit: boolean;
  az_x1: boolean;
  az_x2: boolean;
  el_x1: boolean;
  el_x2: boolean;
  az_homed: boolean;
  az_homing: boolean;
  az_speed: number;
  el_speed: number;
  az_port: string | null;
  el_port: string | null;
  az_available: boolean;
  el_available: boolean;
  table_az_speed: number;
  table_el_speed: number;
  az_brake_engaged: boolean | null;
  el_brake_engaged: boolean | null;
  /** One-shot notification (limit hit etc.); cleared by the backend once read. */
  message: string | null;
  limits: {
    az_min: number;
    az_max: number;
    az_home: number;
    el_min: number;
    el_max: number;
    az_max_rpm: number;
    el_max_rpm: number;
    table_az_max_rpm: number;
    table_el_max_rpm: number;
  };
  /** Human-readable controller status line. */
  status: string;
  joystick: boolean;
  steps: DualApuSequenceStep[];
  configs: string[];
};

export type DualApuAxis = "az" | "el";

export type DualApuPortInfo = { device: string; label: string };

export type DualApuPortsResponse = {
  ports: DualApuPortInfo[];
  az_port: string | null;
  el_port: string | null;
  baudrate: number;
  network: { az?: string; el?: string };
};

export type DualApuScanResult = {
  ports: Array<{
    device: string;
    label: string;
    responds: boolean;
    in_use: DualApuAxis | null;
    remembered: DualApuAxis | null;
  }>;
  suggest: { az: string | null; el: string | null };
  complete: boolean;
  message: string;
};

export type DualApuTableEstimate = { az: number; el: number; total: number };

type StatusText = { status: string };

const base = "/dual-apu";

const post = async <T = StatusText>(path: string, body: Record<string, unknown> = {}) =>
  (await api.post<T>(`${base}${path}`, body)).data;

const get = async <T>(path: string) => (await api.get<T>(`${base}${path}`)).data;

/* =========================================================
   CONTROLLER API
   ========================================================= */

export const dualApuApi = {
  status: () => get<DualApuStatus>("/status"),

  // Ports / communication
  ports: () => get<DualApuPortsResponse>("/ports"),
  connect: (azPort: string, elPort: string, baudrate?: number) =>
    post<{ ok: boolean; status: string }>("/ports", { az_port: azPort, el_port: elPort, baudrate }),
  disconnect: () => post<{ ok: boolean; status: string }>("/disconnect"),
  /** Connect both drives using the ports saved on a dual-axis APU asset. */
  connectAsset: (assetId: string) =>
    post<{ ok: boolean; status: string }>(`/connect-asset/${encodeURIComponent(assetId)}`),
  scan: () => post<DualApuScanResult>("/ports/scan"),
  identify: (port: string) => post<{ ok: boolean; message: string }>("/ports/identify", { port }),
  testNetwork: (azPort: string, elPort: string) =>
    post<{ ok: boolean; az: boolean; el: boolean; message?: string }>("/ports/test-network", {
      az_port: azPort,
      el_port: elPort,
    }),

  // Speeds (RPM)
  setSpeeds: (azSpeed?: number, elSpeed?: number) =>
    post<{ status: string; az_speed: number; el_speed: number }>("/speed", {
      az_speed: azSpeed,
      el_speed: elSpeed,
    }),
  setTableSpeeds: (azSpeed?: number, elSpeed?: number) =>
    post<{ status: string; table_az_speed: number; table_el_speed: number }>("/table/speed", {
      az_speed: azSpeed,
      el_speed: elSpeed,
    }),

  // Motion
  homeAzimuth: () => post("/home"),
  zeroElevation: () => post<{ status: string; elevation: number }>("/zero-elevation"),
  goto: (azTarget: number | null, elTarget: number | null, azSpeed?: number, elSpeed?: number) =>
    post<{ ok: boolean }>("/goto", {
      az_target: azTarget,
      el_target: elTarget,
      az_speed: azSpeed,
      el_speed: elSpeed,
    }),
  jog: (axis: DualApuAxis, direction: "forward" | "reverse", speed?: number) =>
    post<{ ok: boolean }>("/jog", { axis, direction, speed }),
  stop: () => post("/stop"),
  stopAxis: (axis: DualApuAxis) => post(axis === "az" ? "/stop/azimuth" : "/stop/elevation"),

  // Table mode
  estimateTable: (azTarget: number | null, elTarget: number | null, azSpeed?: number, elSpeed?: number) =>
    post<DualApuTableEstimate>("/table/estimate", {
      az_target: azTarget,
      el_target: elTarget,
      az_speed: azSpeed,
      el_speed: elSpeed,
    }),
  runTable: (azTarget: number | null, elTarget: number | null, azSpeed?: number, elSpeed?: number) =>
    post<{ status: string; estimated_seconds: number }>("/table/motion", {
      az_target: azTarget,
      el_target: elTarget,
      az_speed: azSpeed,
      el_speed: elSpeed,
    }),

  // Sequences
  seqAdd: (step: DualApuSequenceStep) => post<{ ok: boolean; step_count: number }>("/sequence/add", step),
  seqClear: () => post<{ ok: boolean }>("/sequence/clear"),
  seqRun: (loop = false) => post("/sequence/run", { loop }),
  seqSave: (name: string) => post<{ ok: boolean; message: string }>("/sequence/save", { name }),
  seqLoad: (name: string) => post<{ ok: boolean; step_count: number }>("/sequence/load", { name }),

  // Joystick
  joystick: (enabled?: boolean) => post<{ joystick: boolean; status: string }>("/joystick", { enabled }),
};

/** Extract the operator-facing reason from a refused dual-axis command. */
export function dualApuErrorMessage(err: unknown): string {
  const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
  if (detail && typeof detail === "object") {
    const d = detail as { message?: unknown; error?: unknown };
    if (d.message) return String(d.message);
    if (d.error) return String(d.error);
  }
  if (typeof detail === "string") return detail;
  return err instanceof Error ? err.message : "Dual-axis APU command failed";
}
