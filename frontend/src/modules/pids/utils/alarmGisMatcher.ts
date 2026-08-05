import { PIDSAlarm, MapConfigSummary, PIDSMapZoneRead, PIDSMapPathRead } from "../api";

export type TopologyMatchStatus = "Valid" | "Approximate" | "No Match";

export interface AlarmGisMatch {
  status: TopologyMatchStatus;
  zone?: PIDSMapZoneRead;
  path?: PIDSMapPathRead;
  distanceAlongPathM?: number;
  progressPercentage?: number;
  message?: string;
}

/**
 * Matches an incoming alarm to the uploaded GIS topology using existing metadata.
 * Does not perform expensive GIS recalculations.
 */
export function matchAlarmToTopology(
  alarm: PIDSAlarm,
  config: MapConfigSummary | null,
  assetId?: string
): AlarmGisMatch {
  if (!config || !config.zones || config.zones.length === 0) {
    return { status: "No Match", message: "No active GIS topology uploaded." };
  }

  if (!assetId) {
    return { status: "No Match", message: "Cannot map alarm: Asset ID is missing from device lookup." };
  }

  // Filter zones to only evaluate the ones belonging to the specific Asset ID if provided
  const availableZones = config.zones.filter(z => z.asset_id === assetId);

  if (availableZones.length === 0) {
    return { status: "No Match", message: `No active GIS topology uploaded for asset ${assetId}.` };
  }

  // 1. Determine zone using stable identifiers. 
  // PIDSAlarm has `zone_id` (UUID from device assignment) and `zone_name`.
  // GIS topology `PIDSMapZoneRead` has `id` (random UUID per upload) and `zone_number`.
  // The most stable mapping is extracting the zone number from alarm.zone_name.
  // Alternatively, if the backend ever syncs zone_id, we can check it.
  let targetZoneNumber: number | null = null;
  
  if (alarm.zone_name) {
    const match = alarm.zone_name.match(/\d+/);
    if (match) {
      targetZoneNumber = parseInt(match[0], 10);
    }
  }

  // Fallback: If zone_name is missing or didn't contain a number, use the point number directly
  if (targetZoneNumber === null && alarm.point != null) {
    targetZoneNumber = alarm.point;
  }

  if (targetZoneNumber === null) {
    // If we can't find a zone, but we have a distance, fall back to absolute distance matching
    if (alarm.location_distance_m != null) {
      return matchAbsoluteDistanceToTopology(alarm.location_distance_m, config, assetId);
    }
    return { 
      status: "No Match", 
      message: `Could not derive zone number from alarm zone name (${alarm.zone_name}) or point.` 
    };
  }

  const zone = availableZones.find((z) => z.zone_number === targetZoneNumber);
  if (!zone) {
    // If the expected zone is missing from topology, fall back to absolute distance matching
    if (alarm.location_distance_m != null) {
      return matchAbsoluteDistanceToTopology(alarm.location_distance_m, config, assetId);
    }
    return { 
      status: "No Match", 
      message: `Topology missing Zone ${targetZoneNumber}.` 
    };
  }

  // If we don't have a valid distance, we can only approximate the zone.
  if (alarm.location_distance_m == null) {
    return {
      status: "Approximate",
      zone,
      message: "Alarm has no distance metadata; cannot map to a specific path."
    };
  }

  // 2. Find the exact path where cumulative distance encompasses the alarm distance.
  const distance = alarm.location_distance_m;
  
  // Sort paths just in case to ensure sequential evaluation
  const paths = [...zone.paths].sort((a, b) => a.sequence_no - b.sequence_no);
  
  let matchedPath: PIDSMapPathRead | undefined;
  
  for (const path of paths) {
    if (!path.is_enabled) continue;
    
    // We use a small epsilon (e.g. 0.01m) to handle floating point boundary conditions
    if (distance >= path.cumulative_start_m - 0.01 && distance <= path.cumulative_end_m + 0.01) {
      matchedPath = path;
      break;
    }
  }

  if (!matchedPath) {
    // If the distance exceeds the configured topology, do not clamp.
    // Fallback: it might be an absolute distance that just happened to have a matching zone number 
    // (e.g. Point 3 but absolute distance 128m).
    return matchAbsoluteDistanceToTopology(distance, config, assetId);
  }

  // 3. Compute derived metrics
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
  
  if (!assetId) {
    return { status: "No Match", message: "Cannot map absolute distance: Asset ID is missing from device lookup." };
  }

  // Filter zones to only evaluate the ones belonging to the specific Asset ID if provided
  const availableZones = config.zones.filter(z => z.asset_id === assetId);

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
      message: `Absolute distance ${distance.toFixed(1)}m exceeds total topology length (${absoluteStart.toFixed(1)}m).`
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
  };
}


/**
 * Enriches an alarm with exact GIS coordinates if it lacks native GPS data (like FlexZone),
 * but has a distance measurement and a matched topology path.
 */
export function enrichAlarmWithTopologyCoords(
  alarm: PIDSAlarm,
  config: MapConfigSummary | null,
  assetId?: string
): PIDSAlarm {
  // If we already have valid, non-zero coordinates, use them directly.
  const hasValidNativeCoords = 
    alarm.latitude != null && 
    alarm.longitude != null && 
    !(alarm.latitude === 0 && alarm.longitude === 0);
  
  if (hasValidNativeCoords || alarm.location_distance_m == null) {
    return alarm;
  }

  // Attempt to match the alarm to a path based on its distance
  const match = matchAlarmToTopology(alarm, config, assetId);
  
  if (match.status === "Valid" && match.path && match.progressPercentage != null) {
    const fraction = match.progressPercentage / 100;
    const start = match.path.start_point;
    const end = match.path.end_point;
    
    // Linear interpolation between the path's start and end coordinates
    const lat = start.latitude + (end.latitude - start.latitude) * fraction;
    const lng = start.longitude + (end.longitude - start.longitude) * fraction;
    
    return {
      ...alarm,
      latitude: lat,
      longitude: lng
    };
  }
  
  return alarm;
}
