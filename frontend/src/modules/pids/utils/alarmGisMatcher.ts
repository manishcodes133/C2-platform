import { PIDSAlarm, PIDSDevice, MapConfigSummary, PIDSMapZoneRead, PIDSMapPathRead, PIDSMapPointRead } from "../api";

export type TopologyMatchStatus = "Valid" | "Approximate" | "No Match";

export interface AlarmGisMatch {
  status: TopologyMatchStatus;
  zone?: PIDSMapZoneRead;
  path?: PIDSMapPathRead;
  point?: PIDSMapPointRead;
  distanceAlongPathM?: number;
  progressPercentage?: number;
  message?: string;
}

/**
 * Matches an incoming alarm to the uploaded GIS topology using existing metadata.
 * Does not perform expensive GIS recalculations.
 *
 * Matching Priority:
 * 1. Direct Topology Point Match (e.g. alarm.point === 7 -> topology point #7)
 * 2. Distance-based path matching (ranging sensors, location_distance_m)
 * 3. Zone-based fallback matching
 * 4. Device coordinates fallback
 * 5. No Match
 */
export function matchAlarmToTopology(
  alarm: PIDSAlarm,
  config: MapConfigSummary | null,
  assetId?: string,
  device?: PIDSDevice | null
): AlarmGisMatch {
  // If no topology is active, check if device coordinates exist
  if (!config || !config.zones || config.zones.length === 0) {
    if (device && device.latitude != null && device.longitude != null && !(device.latitude === 0 && device.longitude === 0)) {
      return { status: "Valid", message: "Matched device location coordinates." };
    }
    return { status: "No Match", message: "No active GIS topology uploaded." };
  }

  // Filter zones to only evaluate the ones belonging to the specific Asset ID if provided
  let availableZones = config.zones;
  if (assetId) {
    const filtered = config.zones.filter(z => !z.asset_id || z.asset_id === assetId);
    if (filtered.length > 0) {
      availableZones = filtered;
    }
  }

  if (availableZones.length === 0) {
    if (device && device.latitude != null && device.longitude != null && !(device.latitude === 0 && device.longitude === 0)) {
      return { status: "Valid", message: "Matched device location coordinates." };
    }
    return { status: "No Match", message: `No active GIS topology uploaded for asset ${assetId}.` };
  }

  // -------------------------------------------------------------------------
  // PRIORITY 1: Direct topology point match
  // -------------------------------------------------------------------------
  if (alarm.point != null) {
    for (const zone of availableZones) {
      for (const path of zone.paths) {
        if (!path.is_enabled) continue;

        if (path.start_point && path.start_point.point_number === alarm.point) {
          return {
            status: "Valid",
            zone,
            path,
            point: path.start_point,
            distanceAlongPathM: 0,
            progressPercentage: 0,
            message: `Matched topology point #${alarm.point} on ${path.path_name} (Zone ${zone.zone_number})`,
          };
        }

        if (path.end_point && path.end_point.point_number === alarm.point) {
          return {
            status: "Valid",
            zone,
            path,
            point: path.end_point,
            distanceAlongPathM: path.path_length_m,
            progressPercentage: 100,
            message: `Matched topology point #${alarm.point} on ${path.path_name} (Zone ${zone.zone_number})`,
          };
        }
      }
    }
  }

  // -------------------------------------------------------------------------
  // PRIORITY 2: Distance-based path matching (Ranging Sensors / FlexZone)
  // -------------------------------------------------------------------------
  if (alarm.location_distance_m != null) {
    const distance = alarm.location_distance_m;

    let targetZoneNumber: number | null = null;
    if (alarm.zone_name) {
      const match = alarm.zone_name.match(/\d+/);
      if (match) {
        targetZoneNumber = parseInt(match[0], 10);
      }
    }

    const zone = targetZoneNumber != null ? availableZones.find((z) => z.zone_number === targetZoneNumber) : undefined;
    if (zone) {
      const paths = [...zone.paths].sort((a, b) => a.sequence_no - b.sequence_no);
      let matchedPath: PIDSMapPathRead | undefined;

      for (const path of paths) {
        if (!path.is_enabled) continue;
        if (distance >= path.cumulative_start_m - 0.01 && distance <= path.cumulative_end_m + 0.01) {
          matchedPath = path;
          break;
        }
      }

      if (matchedPath) {
        const distanceAlongPathM = Math.max(0, distance - matchedPath.cumulative_start_m);
        let progressPercentage = 0;
        if (matchedPath.path_length_m > 0) {
          progressPercentage = (distanceAlongPathM / matchedPath.path_length_m) * 100;
          progressPercentage = Math.min(100, Math.max(0, progressPercentage));
        }

        return {
          status: "Valid",
          zone,
          path: matchedPath,
          distanceAlongPathM,
          progressPercentage,
          message: `Matched distance ${distance.toFixed(1)}m on ${matchedPath.path_name} (Zone ${zone.zone_number})`,
        };
      }
    }

    // Fallback to absolute distance across entire perimeter
    return matchAbsoluteDistanceToTopology(distance, config, assetId);
  }

  // -------------------------------------------------------------------------
  // PRIORITY 3: Zone fallback matching
  // -------------------------------------------------------------------------
  let targetZoneNumber: number | null = null;
  if (alarm.zone_name) {
    const match = alarm.zone_name.match(/\d+/);
    if (match) {
      targetZoneNumber = parseInt(match[0], 10);
    }
  }

  if (targetZoneNumber != null) {
    const zone = availableZones.find((z) => z.zone_number === targetZoneNumber);
    if (zone) {
      const activePath = zone.paths.find((p) => p.is_enabled) || zone.paths[0];
      if (activePath) {
        return {
          status: "Valid",
          zone,
          path: activePath,
          point: activePath.start_point,
          distanceAlongPathM: 0,
          progressPercentage: 0,
          message: `Matched Zone ${zone.zone_number}`,
        };
      }
      return {
        status: "Approximate",
        zone,
        message: `Matched Zone ${zone.zone_number} with no active paths.`,
      };
    }
  }

  // -------------------------------------------------------------------------
  // PRIORITY 4: Device coordinates fallback
  // -------------------------------------------------------------------------
  if (device && device.latitude != null && device.longitude != null && !(device.latitude === 0 && device.longitude === 0)) {
    return {
      status: "Valid",
      message: `Matched device coordinates for ${device.name || "device"}.`,
    };
  }

  return {
    status: "No Match",
    message: "Could not map alarm to topology point, distance path, zone, or device coordinates.",
  };
}

/**
 * Fallback matcher that treats the entire topology as one continuous line.
 * Useful for devices like FlexZone that report distance from the start of the device
 * rather than relative to a specific zone.
 */
export function matchAbsoluteDistanceToTopology(
  distance: number,
  config: MapConfigSummary,
  assetId?: string
): AlarmGisMatch {
  let absoluteStart = 0;
  let matchedPath: PIDSMapPathRead | undefined;
  let matchedZone: PIDSMapZoneRead | undefined;

  let availableZones = config.zones;
  if (assetId) {
    const filtered = config.zones.filter(z => !z.asset_id || z.asset_id === assetId);
    if (filtered.length > 0) {
      availableZones = filtered;
    }
  }

  // Sort zones to ensure we traverse the perimeter in order
  const zones = [...availableZones].sort((a, b) => a.zone_number - b.zone_number);

  for (const zone of zones) {
    const paths = [...zone.paths].sort((a, b) => a.sequence_no - b.sequence_no);

    for (const path of paths) {
      if (!path.is_enabled) continue;

      const absoluteEnd = absoluteStart + path.path_length_m;

      // Check if distance falls within this path
      if (distance >= absoluteStart - 0.01 && distance <= absoluteEnd + 0.01) {
        matchedPath = path;
        matchedZone = zone;
        break;
      }

      absoluteStart = absoluteEnd; // advance for next path
    }
    if (matchedPath) break;
  }

  if (!matchedPath || !matchedZone) {
    return {
      status: "No Match",
      message: `Absolute distance ${distance.toFixed(1)}m exceeds total topology length (${absoluteStart.toFixed(1)}m).`,
    };
  }

  const distanceAlongPathM = Math.max(0, distance - absoluteStart);
  let progressPercentage = 0;
  if (matchedPath.path_length_m > 0) {
    progressPercentage = (distanceAlongPathM / matchedPath.path_length_m) * 100;
    progressPercentage = Math.min(100, Math.max(0, progressPercentage));
  }

  return {
    status: "Valid",
    zone: matchedZone,
    path: matchedPath,
    distanceAlongPathM,
    progressPercentage,
    message: `Matched absolute distance ${distance.toFixed(1)}m on ${matchedPath.path_name}`,
  };
}

/**
 * Enriches an alarm with exact GIS coordinates:
 * Priority 1: Native alarm GPS coordinates (if valid)
 * Priority 2: Direct topology point match (exact point coordinates)
 * Priority 3: Distance-based path interpolation (start_point -> end_point)
 * Priority 4: Zone start point match
 * Priority 5: Device coordinates fallback
 * Priority 6: Return original alarm unchanged (no fabrication)
 */
export function enrichAlarmWithTopologyCoords(
  alarm: PIDSAlarm,
  config: MapConfigSummary | null,
  assetId?: string,
  device?: PIDSDevice | null
): PIDSAlarm {
  // 1. If we already have valid, non-zero coordinates, use them directly.
  const hasValidNativeCoords =
    alarm.latitude != null &&
    alarm.longitude != null &&
    !(alarm.latitude === 0 && alarm.longitude === 0);

  if (hasValidNativeCoords) {
    return alarm;
  }

  // 2. Attempt to match the alarm to topology
  const match = matchAlarmToTopology(alarm, config, assetId, device);

  // 2a. Direct topology point match
  if (match.point && match.point.latitude != null && match.point.longitude != null && !(match.point.latitude === 0 && match.point.longitude === 0)) {
    return {
      ...alarm,
      latitude: match.point.latitude,
      longitude: match.point.longitude,
      altitude: match.point.altitude,
    };
  }

  // 2b. Distance interpolation along matched path
  if (match.status === "Valid" && match.path && match.progressPercentage != null && match.path.start_point && match.path.end_point) {
    const fraction = Math.min(1, Math.max(0, match.progressPercentage / 100));
    const start = match.path.start_point;
    const end = match.path.end_point;

    const lat = start.latitude + (end.latitude - start.latitude) * fraction;
    const lng = start.longitude + (end.longitude - start.longitude) * fraction;

    return {
      ...alarm,
      latitude: lat,
      longitude: lng,
    };
  }

  // 3. Device coordinates fallback
  if (device && device.latitude != null && device.longitude != null && !(device.latitude === 0 && device.longitude === 0)) {
    return {
      ...alarm,
      latitude: device.latitude,
      longitude: device.longitude,
    };
  }

  return alarm;
}
