import api from "./axios";

/**
 * Access Control API client.
 *
 * Backed by the FastAPI module at /api/access-control, which combines the
 * FaceChk AMS cloud (identities + attendance punches) with the platform's own
 * Postgres tables for door / zone / building inventory and live door state.
 *
 * Response fields are already camelCase, so these types line up with the
 * interfaces AccessControlPage.tsx defines locally.
 */

// ── Shared unions (mirror the backend Literal types) ─────────────────────────
export type DoorStatus = "LOCKED" | "UNLOCKED" | "OPEN" | "ALARM" | "OFFLINE";
export type AccessResult = "GRANTED" | "DENIED" | "FORCED" | "TAILGATE";
export type AuthMethod = "CARD" | "FACE" | "PIN" | "BIOMETRIC" | "REMOTE";
export type AreaStatus = "SECURE" | "WARNING" | "ALARM";

// ── Records ──────────────────────────────────────────────────────────────────
export interface AccessDoorRecord {
  id: string;
  name: string;
  zone: string;
  zoneId: string;
  buildingId: string;
  status: DoorStatus;
  lastAccess: string;
  lastUser: string;
  authMethod: AuthMethod;
  online: boolean;
  batteryPct: number;
  doorSensor: "OPEN" | "CLOSED";
  lockState: "LOCKED" | "UNLOCKED";
  tamper: boolean;
  camera: boolean;
  ipAddress?: string;
  firmware?: string;
  hardwareId?: string;
  autoLockSec: number;
  holdOpenSec: number;
  accessLevel: 1 | 2 | 3;
  // Additive fields beyond the page's interface
  floorId?: string;
  facechkDeviceName?: string;
  lastAccessIso?: string;
  lastUserId?: string;
  model?: string;
}

export interface AccessZoneRecord {
  id: string;
  name: string;
  doorsCount: number;
  status: AreaStatus;
  color: string;
  onlineCount?: number;
  alarmCount?: number;
  displayName?: string;
}

export interface AccessFloorRecord {
  id: string;
  label: string;
  doors: string[];
  floorPlanUrl?: string;
}

export interface AccessBuildingRecord {
  id: string;
  name: string;
  code: string;
  lat: number;
  lng: number;
  status: AreaStatus;
  floors: AccessFloorRecord[];
  facechk_office_name?: string;
  facechkOfficeName?: string;
  linkedFaceChkDevice?: string;
  linked_facechk_device?: string;
}

export interface AccessEventRecord {
  id: string;
  time: string;
  result: AccessResult;
  door: string;
  zone: string;
  user: string;
  userId: string;
  method: string;
  occurredAt?: string;
  deviceName?: string;
  attendanceType?: string;
  source?: string;
}

export interface AccessKpis {
  totalDoors: number;
  onlineDoors: number;
  lockedDoors: number;
  alarmDoors: number;
  accessGrantedToday: number;
  accessDeniedToday: number;
  onlinePct: number;
}

export interface AcsConnectionStatus {
  connected: boolean;
  facechkConfigured: boolean;
  lastSyncAt?: string | null;
  lastSyncError?: string | null;
  eventsIngestedLastRun: number;
  syncEnabled: boolean;
}

export interface AccessOverview {
  kpis: AccessKpis;
  doors: AccessDoorRecord[];
  zones: AccessZoneRecord[];
  buildings: AccessBuildingRecord[];
  recentEvents: AccessEventRecord[];
  floorDoorPositions: Record<string, { x: number; y: number }>;
  acs: AcsConnectionStatus;
  generatedAt: string;
}

export interface DoorCommandResult {
  accepted: boolean;
  message: string;
  affectedCount: number;
  doors: AccessDoorRecord[];
}

export interface AccessEventPage {
  items: AccessEventRecord[];
  total: number;
  page: number;
  pageSize: number;
}

const BASE = "/api/access-control";

// ── Building write requests ───────────────────────────────────────────────────

export interface FloorDeviceAssignment {
  id?: string | number;
  deviceId: string | number;
  name?: string;
}

export interface FloorCreatePayload {
  id?: string | number;
  code?: string;
  label?: string;
  floorName?: string;
  floor_name?: string;
  floorNumber?: number;
  floor_number?: number;
  position?: number;
  devices?: FloorDeviceAssignment[];
}

export interface BuildingCreatePayload {
  id?: string | number;
  code: string;
  name: string;
  site_code?: string;
  latitude: number;
  longitude: number;
  coordinates?: [number, number][];
  facechk_office_name?: string;
  facechkOfficeName?: string;
  linkedFaceChkDevice?: string;
  linked_facechk_device?: string;
  position?: number;
  floors: FloorCreatePayload[];
}

// ── Map View & Floor Management Types ───────────────────────────────────────
export interface BuildingDeviceItem {
  id: string | number;
  name: string;
  status: "active" | "inactive";
}

export interface BuildingFloorItem {
  id: string | number;
  floor_name: string;
  floor_number: number;
  devices: BuildingDeviceItem[];
}

export interface MapBuildingItem {
  id: string | number;
  name: string;
  coordinates: [number, number][];
  status?: "active" | "inactive" | "mixed";
  floors: BuildingFloorItem[];
}

export interface BuildingsWithDevicesResponse {
  buildings: MapBuildingItem[];
}

export async function fetchBuildingsWithDevices(buildingId?: string): Promise<BuildingsWithDevicesResponse> {
  const params = buildingId ? { building_id: buildingId } : {};
  try {
    const res = await api.get<BuildingsWithDevicesResponse>("/api/buildings/with-devices", { params });
    return res.data;
  } catch {
    const res = await api.get<BuildingsWithDevicesResponse>(`${BASE}/buildings/with-devices`, { params });
    return res.data;
  }
}


/** Upsert a single building (create if new, update if code already exists). */
export async function saveBuildingConfig(
  payload: BuildingCreatePayload
): Promise<AccessBuildingRecord> {
  const { data } = await api.post<AccessBuildingRecord>(`${BASE}/buildings`, payload);
  return data;
}

/** Delete a building by its code. */
export async function deleteBuildingConfig(code: string): Promise<void> {
  await api.delete(`${BASE}/buildings/${code}`);
}

// ── Reads ────────────────────────────────────────────────────────────────────

/** Everything the operator page renders, in one round trip. */
export async function fetchAccessOverview(): Promise<AccessOverview> {
  const { data } = await api.get<AccessOverview>(`${BASE}/overview`);
  return data;
}

export async function fetchDoors(): Promise<AccessDoorRecord[]> {
  const { data } = await api.get<AccessDoorRecord[]>(`${BASE}/doors`);
  return data;
}

export async function fetchDoor(code: string): Promise<AccessDoorRecord> {
  const { data } = await api.get<AccessDoorRecord>(`${BASE}/doors/${code}`);
  return data;
}

export async function fetchZones(): Promise<AccessZoneRecord[]> {
  const { data } = await api.get<AccessZoneRecord[]>(`${BASE}/zones`);
  return data;
}

export async function fetchBuildings(): Promise<AccessBuildingRecord[]> {
  const { data } = await api.get<AccessBuildingRecord[]>(`${BASE}/buildings`);
  return data;
}

export async function fetchRecentEvents(limit?: number): Promise<AccessEventRecord[]> {
  const { data } = await api.get<AccessEventRecord[]>(`${BASE}/events/recent`, {
    params: limit ? { limit } : undefined,
  });
  return data;
}

export async function fetchEvents(params: {
  page?: number;
  pageSize?: number;
  result?: AccessResult;
  door?: string;
  since?: string;
  until?: string;
}): Promise<AccessEventPage> {
  const { data } = await api.get<AccessEventPage>(`${BASE}/events`, {
    params: {
      page: params.page,
      page_size: params.pageSize,
      result: params.result,
      door: params.door,
      since: params.since,
      until: params.until,
    },
  });
  return data;
}

// ── Commands ─────────────────────────────────────────────────────────────────

/**
 * LOCK or UNLOCK a single door.
 *
 * Resolves with `accepted: false` (not a rejection) when the door is offline
 * or the controller declines, and always carries the refreshed door state.
 */
export async function commandDoor(
  code: string,
  lock: boolean,
  reason?: string
): Promise<DoorCommandResult> {
  const { data } = await api.post<DoorCommandResult>(
    `${BASE}/doors/${code}/command`,
    { lock, reason }
  );
  return data;
}

/** Momentary unlock; the backend relocks the door after `holdOpenSec`. */
export async function grantDoorAccess(
  code: string,
  holdOpenSec?: number,
  reason?: string
): Promise<DoorCommandResult> {
  const { data } = await api.post<DoorCommandResult>(
    `${BASE}/doors/${code}/grant`,
    { hold_open_sec: holdOpenSec, reason }
  );
  return data;
}

/** Lock or unlock every online door in a zone. */
export async function commandZone(
  zoneCode: string,
  lock: boolean,
  reason?: string
): Promise<DoorCommandResult> {
  const { data } = await api.post<DoorCommandResult>(
    `${BASE}/zones/${zoneCode}/command`,
    { lock, reason }
  );
  return data;
}

/** Force one FaceChk poll now, outside the scheduled interval. */
export async function triggerSync(includeEmployees = false): Promise<any> {
  const { data } = await api.post(`${BASE}/sync`, null, {
    params: { include_employees: includeEmployees },
  });
  return data;
}

export async function fetchModuleHealth(): Promise<any> {
  const { data } = await api.get(`${BASE}/health`);
  return data;
}

// ── Live feed ────────────────────────────────────────────────────────────────

export type AccessWsEventType =
  | "access_control.door_state"
  | "access_control.access_event"
  | "access_control.zone_state"
  | "access_control.kpis"
  | "access_control.sync_status";

export interface AccessWsEnvelope<T = any> {
  type: AccessWsEventType;
  payload: T;
}

/**
 * Open the Access Control WebSocket.
 *
 * Derives its origin from the axios base URL so it follows the same host and
 * port as every other API call, and upgrades to wss:// on an https page.
 * Returns a cleanup function that stops the heartbeat and closes the socket.
 */
export function openAccessControlSocket(
  onMessage: (envelope: AccessWsEnvelope) => void,
  onStatusChange?: (connected: boolean) => void
): () => void {
  const httpBase = (api.defaults.baseURL || window.location.origin).replace(/\/$/, "");
  const wsUrl = `${httpBase.replace(/^http/, "ws")}${BASE}/ws`;

  let socket: WebSocket | null = null;
  let heartbeat: ReturnType<typeof setInterval> | null = null;
  let closedByCaller = false;

  try {
    socket = new WebSocket(wsUrl);
  } catch {
    onStatusChange?.(false);
    return () => {};
  }

  socket.onopen = () => {
    onStatusChange?.(true);
    // The server replies "pong"; this keeps intermediaries from idling us out.
    heartbeat = setInterval(() => {
      if (socket?.readyState === WebSocket.OPEN) socket.send("ping");
    }, 25000);
  };

  socket.onmessage = (event) => {
    if (event.data === "pong") return;
    try {
      onMessage(JSON.parse(event.data) as AccessWsEnvelope);
    } catch {
      /* ignore malformed frames rather than breaking the feed */
    }
  };

  socket.onerror = () => onStatusChange?.(false);

  socket.onclose = () => {
    if (heartbeat) clearInterval(heartbeat);
    if (!closedByCaller) onStatusChange?.(false);
  };

  return () => {
    closedByCaller = true;
    if (heartbeat) clearInterval(heartbeat);
    socket?.close();
  };
}

export interface AccessEventDetail {
  id: string;
  time: string;
  result: AccessResult;
  door: string;
  zone: string;
  user: string;
  userId: string;
  method: "CARD" | "FACE" | "PIN" | "BIOMETRIC" | "REMOTE";
  occurredAt?: string;
  deviceName?: string;
  buildingName?: string;
  attendanceType?: string;
  officeName?: string;
  departmentName?: string;
  shiftName?: string;
  email?: string;
  phone?: string;
  profilePictureUrl?: string;
  imageB64?: string;
  enrolledPicture?: string;
  devicePicture?: string;
  devicePictureBase64?: string;
  enrolledPictureUrl?: string;
  devicePictureUrl?: string;
}

export async function fetchEventDetails(eventId: string): Promise<AccessEventDetail> {
  const { data } = await api.get<{ success: boolean; event: AccessEventDetail }>(
    `${BASE}/events/${eventId}`
  );
  return data.event;
}

