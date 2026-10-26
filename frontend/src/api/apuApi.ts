// import api from "./axios";

// export type ApuMessage = {
//   seq: number;
//   time: number;
//   level: "info" | "warning" | "error";
//   text: string;
// };

// export type ApuState = "IDLE" | "HOMING" | "MOVING" | "JOGGING";

// export type ApuMode = "hardware" | "simulator";

// export type ApuStatus = {
//   mode: ApuMode;
//   /** Simulator address in use, or the configured default (APU_SIM_URL) */
//   sim_url: string;
//   /** Simulator unit name (simulator mode only) */
//   name?: string | null;
//   connected: boolean;
//   comm_ok: boolean;
//   /** COM port, or "ip:port" in simulator mode */
//   port: string;
//   baudrate: number | null;
//   slave: number | null;
//   eg: number | null;
//   homed: boolean;
//   home_source: "homing" | "sensor" | null;
//   state: ApuState;
//   busy: boolean;
//   angle: number | null;
//   raw_counts: number | null;
//   motor_rot: number | null;
//   target: number | null;
//   velocity_dps: number;
//   limits: { min: number; max: number; home_angle: number };
//   speed: { default_dps: number; jog_dps: number; home_rpm: number; max_dps: number; rpm_per_dps: number };
//   sensors: { home: boolean | null; limit: boolean | null };
//   brake_engaged: boolean | null;
//   servo_enabled: boolean;
//   moving: boolean;
//   fault: boolean;
//   alarms: string[];
//   last_result: { target: number; final: number; error: number; outcome: string; time: number } | null;
//   compass: { connected: boolean; live?: boolean; port?: string; heading?: number | null };
//   messages: ApuMessage[];
// };

// export type ApuPort = { device: string; description: string };

// export type ApuTrackStatus = {
//   enabled: boolean;
//   target_id: string | null;
//   system_id: string | null;
//   last_doa: number | null;
//   last_command: number | null;
//   last_command_at: number | null;
//   last_error: string | null;
//   moves: number;
// };

// type CommandResponse ={ ok: boolean; status: ApuStatus };

// const post = async (path: string, body: Record<string, unknown> = {}) =>
//   (await api.post<CommandResponse>(`/apu${path}`, body)).data;

// export const apuApi = {
//   status: async () => (await api.get<ApuStatus>("/apu/status")).data,
//   ports: async () => (await api.get<ApuPort[]>("/apu/ports")).data,
//   connect: (port: string, baudrate: number, slave?: number) => post("/connect", { mode: "hardware", port, baudrate, slave }),
//   connectSimulator: (simUrl: string) => post("/connect", { mode: "simulator", sim_url: simUrl }),
//   disconnect: () => post("/disconnect"),
//   home: (rpm?: number) => post("/home", { rpm }),
//   goto: (angle: number, dps?: number) => post("/goto", { angle, dps }),
//   moveBy: (delta: number, dps?: number) => post("/move-by", { delta, dps }),
//   jog: (direction: "+" | "-", dps?: number) => post("/jog", { direction, dps }),
//   stop: () => post("/stop"),
//   brake: (engage: boolean) => post(engage ? "/brake/engage" : "/brake/release"),
//   resetAlarm: () => post("/reset-alarm"),
//   compassConnect: (port: string) => post("/compass/connect", { port }),
//   compassDisconnect: () => post("/compass/disconnect"),
//   trackStatus: async () => (await api.get<ApuTrackStatus>("/apu/track")).data,
//   trackTarget: async (targetId: string, systemId?: string, doa?: number) =>
//     (await api.post<ApuTrackStatus>("/apu/track", { target_id: targetId, system_id: systemId, doa })).data,
//   trackStop: async () => (await api.post<ApuTrackStatus>("/apu/track/stop")).data,
// };

// /** Extract the operator-facing reason from a refused command (HTTP 409) or other error. */
// export function apuErrorMessage(err: unknown): string {
//   const detail = (err as { response?: { data?: { detail?: unknown } } })?.response?.data?.detail;
//   if (detail && typeof detail === "object" && "message" in detail) return String((detail as { message: unknown }).message);
//   if (typeof detail === "string") return detail;
//   return err instanceof Error ? err.message : "APU command failed";
// }


import api from "./axios";

/* =========================================================
   APU ASSET / PROFILE TYPES
   ========================================================= */

export type ApuConnectionMode = "SERIAL" | "TCP";
export type ApuConnectionType = "SINGLE" | "DUAL";
export type ApuAssetStatus = "ACTIVE" | "INACTIVE";

export type ApuAssetPayload = {
  name: string;
  status?: ApuAssetStatus;
  connection_type?: ApuConnectionType;
  connection_mode: ApuConnectionMode;
  baud_rate?: number | null;
  com_address?: string | null;
  ip_address?: string | null;
  port?: number | null;
};

export type ApuAssetProfile = {
  id?: string;
  asset_id: string;
  name?: string;
  status?: ApuAssetStatus;
  connection_type?: ApuConnectionType | null;
  connection_mode?: ApuConnectionMode | null;
  baud_rate?: number | null;
  com_address?: string | null;
  com_port?: string | null;
  ip_address?: string | null;
  port?: number | null;
};

export type ApuAssetCreateResponse = {
  id?: string;
  asset_id?: string;
  name?: string;
  status?: ApuAssetStatus;
  connection_type?: ApuConnectionType;
  connection_mode?: ApuConnectionMode;
  baud_rate?: number | null;
  com_address?: string | null;
  ip_address?: string | null;
  port?: number | null;
  apu_profile?: ApuAssetProfile;
  message?: string;
};

/* =========================================================
   APU CONTROLLER TYPES
   ========================================================= */

export type ApuMessage = {
  seq: number;
  time: number;
  level: "info" | "warning" | "error";
  text: string;
};

export type ApuState = "IDLE" | "HOMING" | "MOVING" | "JOGGING";

export type ApuMode = "hardware" | "simulator";

export type ApuStatus = {
  mode: ApuMode;
  sim_url: string;
  name?: string | null;
  connected: boolean;
  comm_ok: boolean;
  port: string;
  baudrate: number | null;
  slave: number | null;
  eg: number | null;
  homed: boolean;
  home_source: "homing" | "sensor" | null;
  state: ApuState;
  busy: boolean;
  angle: number | null;
  raw_counts: number | null;
  motor_rot: number | null;
  target: number | null;
  velocity_dps: number;
  limits: {
    min: number;
    max: number;
    home_angle: number;
  };
  speed: {
    default_dps: number;
    jog_dps: number;
    home_rpm: number;
    max_dps: number;
    rpm_per_dps: number;
  };
  sensors: {
    home: boolean | null;
    limit: boolean | null;
  };
  brake_engaged: boolean | null;
  servo_enabled: boolean;
  moving: boolean;
  fault: boolean;
  alarms: string[];
  last_result: {
    target: number;
    final: number;
    error: number;
    outcome: string;
    time: number;
  } | null;
  compass: {
    connected: boolean;
    live?: boolean;
    port?: string;
    heading?: number | null;
  };
  messages: ApuMessage[];
};

export type ApuPort = {
  device: string;
  description: string;
};

export type ApuTrackStatus = {
  enabled: boolean;
  target_id: string | null;
  system_id: string | null;
  last_doa: number | null;
  last_command: number | null;
  last_command_at: number | null;
  last_error: string | null;
  moves: number;
};

type CommandResponse = {
  ok: boolean;
  status: ApuStatus;
};

/* =========================================================
   CONTROLLER REQUEST HELPER
   Preserves the existing controller endpoints.
   ========================================================= */

const post = async (
  path: string,
  body: Record<string, unknown> = {}
) => {
  return (await api.post<CommandResponse>(`/apu${path}`, body)).data;
};

/* =========================================================
   APU ASSET CRUD API
   IMPORTANT:
   Confirm these paths against your backend router.
   ========================================================= */

/**
 * Create an APU asset and its profile.
 *
 * Assumed endpoint: POST /apu
 */
export async function createApu(
  payload: ApuAssetPayload
): Promise<ApuAssetCreateResponse> {
  const response = await api.post<ApuAssetCreateResponse>(
    "/apu",
    payload
  );

  return response.data;
}

/**
 * Retrieve an APU profile.
 *
 * Assumed endpoint: GET /apu/{assetId}
 */
export async function getApu(assetId: string): Promise<ApuAssetProfile> {
  const response = await api.get<ApuAssetProfile>(
    `/apu/${encodeURIComponent(assetId)}`
  );

  return response.data;
}

/**
 * Update an APU asset/profile.
 *
 * Assumed endpoint: PUT /apu/{assetId}
 */
export async function updateApu(
  assetId: string,
  payload: Partial<ApuAssetPayload>
): Promise<ApuAssetCreateResponse> {
  const response = await api.put<ApuAssetCreateResponse>(
    `/apu/${encodeURIComponent(assetId)}`,
    payload
  );

  return response.data;
}

/**
 * Delete an APU asset/profile.
 *
 * Assumed endpoint: DELETE /apu/{assetId}
 */
export async function deleteApu(
  assetId: string
): Promise<void> {
  await api.delete(`/apu/${encodeURIComponent(assetId)}`);
}

/* Optional grouped exports for callers that prefer apuAssetApi. */
export const apuAssetApi = {
  create: createApu,
  get: getApu,
  update: updateApu,
  delete: deleteApu,
};

/* =========================================================
   APU HARDWARE / SIMULATOR CONTROLLER API
   Existing controller functions preserved.
   ========================================================= */

export const apuApi = {
  status: async () =>
    (await api.get<ApuStatus>("/apu/status")).data,

  ports: async () =>
    (await api.get<ApuPort[]>("/apu/ports")).data,

  connect: (
    port: string,
    baudrate: number,
    slave?: number
  ) =>
    post("/connect", {
      mode: "hardware",
      port,
      baudrate,
      slave,
    }),

  connectSimulator: (simUrl: string) =>
    post("/connect", {
      mode: "simulator",
      sim_url: simUrl,
    }),

  disconnect: () => post("/disconnect"),

  home: (rpm?: number) => post("/home", { rpm }),

  goto: (angle: number, dps?: number) =>
    post("/goto", { angle, dps }),

  moveBy: (delta: number, dps?: number) =>
    post("/move-by", { delta, dps }),

  jog: (direction: "+" | "-", dps?: number) =>
    post("/jog", { direction, dps }),

  stop: () => post("/stop"),

  brake: (engage: boolean) =>
    post(
      engage ? "/brake/engage" : "/brake/release"
    ),

  resetAlarm: () => post("/reset-alarm"),

  compassConnect: (port: string) =>
    post("/compass/connect", { port }),

  compassDisconnect: () =>
    post("/compass/disconnect"),

  trackStatus: async () =>
    (await api.get<ApuTrackStatus>("/apu/track")).data,

  trackTarget: async (
    targetId: string,
    systemId?: string,
    doa?: number
  ) =>
    (
      await api.post<ApuTrackStatus>("/apu/track", {
        target_id: targetId,
        system_id: systemId,
        doa,
      })
    ).data,

  trackStop: async () =>
    (await api.post<ApuTrackStatus>("/apu/track/stop")).data,
};

/* =========================================================
   ERROR MESSAGE HELPER
   ========================================================= */

export function apuErrorMessage(err: unknown): string {
  const detail = (
    err as {
      response?: {
        data?: {
          detail?: unknown;
        };
      };
    }
  )?.response?.data?.detail;

  if (
    detail &&
    typeof detail === "object" &&
    "message" in detail
  ) {
    return String(
      (detail as { message: unknown }).message
    );
  }

  if (typeof detail === "string") {
    return detail;
  }

  return err instanceof Error
    ? err.message
    : "APU command failed";
}
