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
  /** Which APU asset this status belongs to (sent on the status WebSocket). */
  apu_id?: string | null;
  /** Dual-axis APUs also report their elevation (deg); `mode` is then "dual". */
  elevation?: number | null;
  mode: ApuMode;
  status?: "CONNECTED" | "DISCONNECTED" | "CONNECTING" | "ERROR" | string;
  connection_type?: "serial" | "tcp" | "network" | string;
  sim_url?: string;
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
    x1?: { active: boolean; label: string; trip_ep: number | null; trip_angle: number | null };
    x2?: { active: boolean; label: string; trip_ep: number | null; trip_angle: number | null };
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
  limit_trigger?: any;
  last_home_cross?: any;
  compass: {
    connected: boolean;
    live?: boolean;
    port?: string;
    heading?: number | null;
  };
  messages: ApuMessage[];
  last_connected?: string | null;
  last_error?: string | null;
};

export type ApuPort = {
  device: string;
  description: string;
};

export type ApuTrackStatus = {
  apu_id?: string;
  enabled: boolean;
  /** AUTO: the backend assigns targets itself. Lives in backend memory, so a restart resets it to MANUAL. */
  operating_mode?: "AUTO" | "MANUAL";
  /** How the current session was started: AUTO (backend-assigned) or MANUAL (operator). */
  tracking_mode?: "AUTO" | "MANUAL";
  target_id: string | null;
  system_id: string | null;
  last_doa: number | null;
  last_command: number | null;
  last_command_at: number | null;
  last_error: string | null;
  moves: number;
  // Dual-axis (azimuth + elevation) tracking
  mode?: "single" | "dual";
  /** Elevation (deg) the dual-axis APU holds while tracking (default 30). */
  el_target?: number | null;
  /** Distance used to aim the APU (m), and where it came from. */
  range_m?: number | null;
  /** reading = in the DF packet; operator = typed in; circle_range = the DF asset's Circle Range. */
  range_source?: "reading" | "operator" | "circle_range" | "configured" | null;
  /** True while the APU is tracking, fresh and pointing at the bearing (HPM interlock). */
  on_target?: boolean | null;
  baseline_m?: number | null;
  reading_age_s?: number | null;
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
  body: Record<string, unknown> = {},
  apuId?: string
) => {
  return (
    await api.post<CommandResponse>(`/apu${path}`, body, {
      params: apuId ? { apu_id: apuId } : undefined,
    })
  ).data;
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
  status: async (apuId?: string) =>
    (
      await api.get<ApuStatus>(apuId ? "/apu/status2" : "/apu/status", {
        params: apuId ? { apu_id: apuId } : undefined,
      })
    ).data,

  // Live status through WebSocket
  connectStatusWebSocket: (
    apuId: string,
    onStatus: (status: ApuStatus) => void,
    onConnectionChange?: (connected: boolean) => void,
    onError?: (error: string) => void
  ): (() => void) => {
    const wsBase =
      window.location.protocol === "https:" ? `wss://${window.location.host}` : `ws://${window.location.hostname}:8000`;

    const socket = new WebSocket(
      `${wsBase}/apu/ws/${encodeURIComponent(apuId)}`
    );

    socket.onopen = () => {
      onConnectionChange?.(true);
    };

    socket.onmessage = (event: MessageEvent<string>) => {
      try {
        const message = JSON.parse(event.data);

        if (message.type === "apu_status" && message.data) {
          onStatus(message.data as ApuStatus);
        } else if (message.type === "error") {
          onError?.(message.message || "APU status error");
        }
      } catch {
        onError?.("Failed to parse APU WebSocket message");
      }
    };

    socket.onerror = () => {
      onError?.("APU WebSocket connection error");
    };

    socket.onclose = () => {
      onConnectionChange?.(false);
    };

    // Call this function in the React effect cleanup.
    return () => {
      socket.close();
    };
  },

  ports: async () =>
    (await api.get<ApuPort[]>("/apu/ports")).data,

  connect: (
    port: string,
    baudrate?: number,
    slave?: number,
    apuId?: string
  ) =>
    post("/connect", {
      mode: "hardware",
      port,
      baudrate: baudrate ?? 9600,
      slave: slave ?? 32,
      apu_id: apuId,
    }),

  connectHardware: (params: {
    port?: string | number;
    host?: string;
    baudrate?: number;
    slave?: number;
    apu_id?: string;
  }) =>
    post("/connect", {
      mode: "hardware",
      ...params,
    }),

  connectSimulator: (simUrl: string, apuId?: string) =>
    post("/connect", {
      mode: "simulator",
      apu_id: apuId,
      sim_url: simUrl,
    }),

  disconnect: (apuId?: string) =>
    api.post<CommandResponse>("/apu/disconnect", null, {
      params: apuId ? { apu_id: apuId } : undefined,
    }).then((res) => res.data),

  // Optional trailing apuId targets that APU's controller (query param).
  home: (rpm?: number, apuId?: string) =>
    post("/home", { rpm }, apuId),

  goto: (angle: number, dps?: number, apuId?: string) =>
    post("/goto", { angle, dps }, apuId),

  moveBy: (delta: number, dps?: number, apuId?: string) =>
    post("/move-by", { delta, dps }, apuId),

  jog: (direction: "+" | "-", dps?: number, apuId?: string) =>
    post("/jog", { direction, dps }, apuId),

  stop: (apuId?: string) => post("/stop", {}, apuId),

  brake: (engage: boolean, apuId?: string) =>
    post(
      engage ? "/brake/engage" : "/brake/release",
      {},
      apuId
    ),

  resetAlarm: (apuId?: string) => post("/reset-alarm", {}, apuId),

  compassConnect: (port: string) =>
    post("/compass/connect", { port }),

  compassDisconnect: () =>
    post("/compass/disconnect"),

  trackStatus: async (apuId: string) =>
    (await api.get<ApuTrackStatus>("/apu/track", {
        params: { apu_id: apuId },
      })
    ).data,

  trackTarget: async (
    apuId: string,
    targetId: string,
    systemId?: string,
    doa?: number,
    /** Dual-axis only: elevation to hold while tracking (backend default 30). */
    elevation?: number
  ) =>
    (
      await api.post<ApuTrackStatus>("/apu/track", {
        apu_id: apuId,
        target_id: targetId,
        system_id: systemId,
        doa,
        el: elevation,
      })
    ).data,

  /** Change the elevation a dual-axis APU holds while tracking; applied at once. */
  trackElevation: async (apuId: string, elevation: number) =>
    (await api.post<ApuTrackStatus>("/apu/track/elevation", { apu_id: apuId, el: elevation })).data,

  setTrackingMode: async (
    apuId: string,
    mode: "AUTO" | "MANUAL"
  ) => {
    const response = await api.post("/apu/tracking-mode", {
      apu_id: apuId,
      mode,
    });

    return response.data;
  },

  // trackStop: async () =>
  //   (await api.post<ApuTrackStatus>("/apu/track/stop")).data,
  trackStop: async (apuId: string) =>
    (
      await api.post<ApuTrackStatus>("/apu/track/stop", null, {
        params: { apu_id: apuId },
      })
    ).data,
};

// /* =========================================================
//    ERROR MESSAGE HELPER
//    ========================================================= */

// export function apuErrorMessage(err: unknown): string {
//   const detail = (
//     err as {
//       response?: {
//         data?: {
//           detail?: unknown;
//         };
//       };
//     }
//   )?.response?.data?.detail;

//   if (
//     detail &&
//     typeof detail === "object" &&
//     "message" in detail
//   ) {
//     return String(
//       (detail as { message: unknown }).message
//     );
//   }

//   if (typeof detail === "string") {
//     return detail;
//   }

//   return err instanceof Error
//     ? err.message
//     : "APU command failed";
// }



// export type ApuAssetOption = {
//   id: string; // UUID from public.assets.id
//   name: string;
//   type: string;
//   status?: string | null;
// };

// export const listApuAssets = async (): Promise<ApuAssetOption[]> => {
//   const response = await api.get<ApuAssetOption[]>("/assets/apu");
//   return response.data;
// };



export const apuApi2 = {
  // Get status for a specific APU or default controller
  status: async (apuId?: string) =>
    (
      await api.get<ApuStatus>(apuId ? "/apu/status2" : "/apu/status", {
        params: apuId ? { apu_id: apuId } : undefined,
      })
    ).data,

  ports: async () =>
    (await api.get<ApuPort[]>("/apu/ports")).data,

  connect: (
    apuId: string,
    port: string,
    baudrate: number,
    slave?: number
  ) =>
    post("/connect", {
      apu_id: apuId,
      mode: "hardware",
      port,
      baudrate,
      slave,
    }),

  connectSimulator: (apuId: string, simUrl: string) =>
    post("/connect", {
      apu_id: apuId,
      mode: "simulator",
      sim_url: simUrl,
    }),

  disconnect: (apuId?: string) =>
    api.post<CommandResponse>("/apu/disconnect", null, {
      params: apuId ? { apu_id: apuId } : undefined,
    }).then((res) => res.data),

  home: (apuId: string, rpm?: number) =>
    post("/home", { apu_id: apuId, rpm }),

  goto: (apuId: string, angle: number, dps?: number) =>
    post("/goto", { apu_id: apuId, angle, dps }),

  moveBy: (apuId: string, delta: number, dps?: number) =>
    post("/move-by", { apu_id: apuId, delta, dps }),

  jog: (
    apuId: string,
    direction: "+" | "-",
    dps?: number
  ) =>
    post("/jog", { apu_id: apuId, direction, dps }),

  stop: (apuId: string) =>
    post("/stop", { apu_id: apuId }),

  brake: (apuId: string, engage: boolean) =>
    post(
      engage ? "/brake/engage" : "/brake/release",
      { apu_id: apuId }
    ),

  resetAlarm: (apuId: string) =>
    post("/reset-alarm", { apu_id: apuId }),

  compassConnect: (apuId: string, port: string) =>
    post("/compass/connect", { apu_id: apuId, port }),

  compassDisconnect: (apuId: string) =>
    post("/compass/disconnect", { apu_id: apuId }),

  // Get tracking status for a specific APU
  trackStatus: async (apuId: string) =>
    (
      await api.get<ApuTrackStatus>("/apu/track", {
        params: { apu_id: apuId },
      })
    ).data,

  // Send tracking data to a specific APU
  trackTarget: async (
    apuId: string,
    targetId: string,
    systemId?: string,
    doa?: number
  ) =>
    (
      await api.post<ApuTrackStatus>("/apu/track", {
        apu_id: apuId,
        target_id: targetId,
        system_id: systemId,
        doa,
      })
    ).data,

  // Stop tracking for a specific APU
  // trackStop: async (apuId: string) =>
  //   (
  //     await api.post<ApuTrackStatus>(
  //       "/apu/track/stop",
  //       null,
  //       { params: { apu_id: apuId } }
  //     )
  //   ).data,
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

export type ApuAssetOption = {
  id: string;
  name: string;
  type: string;
  status?: string | null;
  /** SINGLE (azimuth only) or DUAL (azimuth + elevation). */
  apu_connection_type?: "SINGLE" | "DUAL" | null;
};

export const listApuAssets = async (): Promise<ApuAssetOption[]> => {
  const response = await api.get<ApuAssetOption[]>("/assets/apu");
  return response.data;
};
