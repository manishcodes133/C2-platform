/**
 * Camera Management rows
 * ======================
 * Merges the provider catalog (Redis, via /cameras/catalog) with the cameras
 * stored in the database (/cameras/managed) into one row per camera.
 *
 * Match key mirrors the backend (CameraService.get_catalog / select_from_catalog):
 *   1. VMS configuration + external ID  (DB unique constraint)
 *   2. provider + external ID           (legacy DB rows without a configuration,
 *                                        or catalog entries without a configuration)
 * External ID alone is NOT unique across providers / VMS servers.
 */

import type { VMSCamera, VMSManagedCamera } from "../../vms/api";
import { isNativeProvider } from "../../vms/utils/nativeProviders";
import type { NativeCamera } from "../api/nativeCameras";

export const NOT_IN_PROVIDER = "Not in provider";
export const PROVIDER_UNAVAILABLE = "Provider unavailable";

export type ManagedFilter = "all" | "managed" | "unmanaged" | "deselected";

export type CameraRow = {
  /** Stable React key / busy-state key. */
  key: string;
  /** VMSCamera UUID when the camera exists in the database. */
  dbId: string | null;
  name: string;
  externalId: string;
  provider: string;
  configId: string | null;
  status: string;
  inProvider: boolean;
  isSelected: boolean;
  lat: number | null;
  lon: number | null;
  /** Free-text location label stored on the camera (not the coordinates). */
  locationLabel: string | null;
  /** null when the camera is not in the database. */
  eventCount: number | null;
  createdAt: string | null;
  /** Raw catalog entry, passed to select-from-catalog. */
  catalogCamera: VMSCamera | null;
  /** C2-native ONVIF/RTSP camera (no external VMS). */
  isNative: boolean;
  /** Native cameras only. */
  ipAddress: string | null;
};

export type RowFilters = {
  search: string;
  status: string;
  managed: ManagedFilter;
};

const toNumber = (value: unknown): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const configKey = (configId: string, externalId: string) => `cfg:${configId}|${externalId}`;
const providerKey = (provider: string, externalId: string) =>
  `prov:${(provider || "").toLowerCase()}|${externalId}`;

const catalogConfigId = (cam: VMSCamera): string | null => {
  const anyCam = cam as VMSCamera & { vms_config_id?: string | null; config_id?: string | null };
  return anyCam.vms_config_id || anyCam.config_id || null;
};

const catalogExternalId = (cam: VMSCamera): string =>
  String(cam.provider_camera_id ?? cam.id ?? "");

/** Coordinates as shown in the Location column (also used by search). */
export const formatCoordinates = (row: Pick<CameraRow, "lat" | "lon">): string =>
  row.lat !== null && row.lon !== null ? `${row.lat.toFixed(6)}, ${row.lon.toFixed(6)}` : "";

export function mergeCameraRows(
  catalog: VMSCamera[],
  allDbCameras: VMSManagedCamera[],
  catalogAvailable: boolean
): CameraRow[] {
  // Native cameras are listed by nativeCameraRows(); they have no provider catalog.
  const dbCameras = allDbCameras.filter((db) => !isNativeProvider(db.provider));
  const byConfig = new Map<string, VMSManagedCamera>();
  const legacyByProvider = new Map<string, VMSManagedCamera>(); // DB rows without a configuration
  const anyByProvider = new Map<string, VMSManagedCamera>();

  for (const db of dbCameras) {
    const ext = String(db.external_id ?? "");
    const pk = providerKey(db.provider, ext);
    if (db.vms_config_id) byConfig.set(configKey(db.vms_config_id, ext), db);
    else legacyByProvider.set(pk, db);
    if (!anyByProvider.has(pk)) anyByProvider.set(pk, db);
  }

  const rows: CameraRow[] = [];
  const matchedDbIds = new Set<string>();
  const seenCatalog = new Set<string>();

  for (const cam of catalog) {
    const ext = catalogExternalId(cam);
    if (!ext) continue;
    const cfg = catalogConfigId(cam);
    const provider = cam.provider || "";

    // The catalog can contain the same camera under a config key and a provider key.
    const dedupeKey = cfg ? configKey(cfg, ext) : providerKey(provider, ext);
    const providerDedupeKey = providerKey(provider, ext);
    if (seenCatalog.has(dedupeKey) || (!cfg && seenCatalog.has(providerDedupeKey))) continue;
    seenCatalog.add(dedupeKey);
    seenCatalog.add(providerDedupeKey);

    let db: VMSManagedCamera | undefined = cfg
      ? byConfig.get(configKey(cfg, ext)) ?? legacyByProvider.get(providerDedupeKey)
      : anyByProvider.get(providerDedupeKey);
    if (db && matchedDbIds.has(db.id)) db = undefined;
    if (db) matchedDbIds.add(db.id);

    const dbLat = toNumber(db?.lat);
    const dbLon = toNumber(db?.lon);
    const hasDbCoords = dbLat !== null && dbLon !== null;

    rows.push({
      key: db ? `db:${db.id}` : `cat:${cfg ?? provider}|${ext}`,
      dbId: db?.id ?? null,
      name: cam.name || db?.name || ext,
      externalId: ext,
      provider: provider || db?.provider || "",
      configId: cfg ?? db?.vms_config_id ?? null,
      status: cam.status || "unknown",
      inProvider: true,
      isSelected: db ? Boolean(db.is_selected) : false,
      // Saved (manual) location wins; otherwise whatever the provider reports.
      lat: hasDbCoords ? dbLat : toNumber(cam.lat),
      lon: hasDbCoords ? dbLon : toNumber(cam.lon),
      locationLabel: db?.location ?? cam.location ?? null,
      eventCount: db ? db.event_count : null,
      createdAt: db ? db.created_at ?? null : null,
      catalogCamera: cam,
      isNative: false,
      ipAddress: null,
    });
  }

  for (const db of dbCameras) {
    if (matchedDbIds.has(db.id)) continue;
    rows.push({
      key: `db:${db.id}`,
      dbId: db.id,
      name: db.name,
      externalId: String(db.external_id ?? ""),
      provider: db.provider,
      configId: db.vms_config_id ?? null,
      status: catalogAvailable ? NOT_IN_PROVIDER : PROVIDER_UNAVAILABLE,
      inProvider: false,
      isSelected: Boolean(db.is_selected),
      lat: toNumber(db.lat),
      lon: toNumber(db.lon),
      locationLabel: db.location ?? null,
      eventCount: db.event_count,
      createdAt: db.created_at ?? null,
      catalogCamera: null,
      isNative: false,
      ipAddress: null,
    });
  }

  return rows.sort((a, b) => a.name.localeCompare(b.name));
}

/** Rows for C2-native cameras. Status is the measured connection state, never assumed. */
export function nativeCameraRows(native: NativeCamera[]): CameraRow[] {
  return native.map((cam) => ({
    key: `db:${cam.id}`,
    dbId: cam.id,
    name: cam.name,
    externalId: cam.camera_id,
    provider: cam.provider,
    configId: null,
    status: cam.is_selected ? cam.connection_state || cam.status || "unknown" : "unmanaged",
    inProvider: false,
    isSelected: cam.is_selected,
    lat: toNumber(cam.latitude),
    lon: toNumber(cam.longitude),
    locationLabel: cam.location ?? null,
    eventCount: cam.event_count ?? 0,
    createdAt: cam.created_at ?? null,
    catalogCamera: null,
    isNative: true,
    ipAddress: cam.ip_address ?? null,
  }));
}

export function filterCameraRows(rows: CameraRow[], filters: RowFilters): CameraRow[] {
  const term = filters.search.trim().toLowerCase();
  return rows.filter((row) => {
    if (term) {
      const haystack = [row.name, row.externalId, row.locationLabel ?? "", row.ipAddress ?? "", formatCoordinates(row)]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(term)) return false;
    }
    if (filters.status && row.status !== filters.status) return false;
    switch (filters.managed) {
      case "managed":
        return row.isSelected;
      case "unmanaged":
        return !row.isSelected;
      case "deselected":
        return row.dbId !== null && !row.isSelected;
      default:
        return true;
    }
  });
}

export function countCameraRows(rows: CameraRow[]) {
  return {
    provider: rows.filter((r) => r.inProvider).length,
    managed: rows.filter((r) => r.isSelected).length,
    database: rows.filter((r) => r.dbId !== null).length,
  };
}
