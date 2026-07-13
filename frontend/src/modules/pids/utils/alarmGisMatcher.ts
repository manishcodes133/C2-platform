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
  config: MapConfigSummary | null
): AlarmGisMatch {
  if (!config || !config.zones || config.zones.length === 0) {
    return { status: "No Match", message: "No active GIS topology uploaded." };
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

  if (targetZoneNumber === null) {
    return { 
      status: "No Match", 
      message: `Could not derive zone number from alarm zone name: ${alarm.zone_name}` 
    };
  }

  const zone = config.zones.find((z) => z.zone_number === targetZoneNumber);
  if (!zone) {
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
    if (distance > zone.total_length_m) {
      return {
        status: "No Match",
        zone,
        message: `Topology Match Failed: Alarm distance (${distance.toFixed(1)}m) exceeds configured Zone ${zone.zone_number} length (${zone.total_length_m.toFixed(1)}m).`
      };
    } else {
      return {
        status: "No Match",
        zone,
        message: `Topology Match Failed: No valid enabled path found at distance ${distance.toFixed(1)}m in Zone ${zone.zone_number}.`
      };
    }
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
