/**
 * Perimeter Map — react-leaflet powered map used inside the Overview tab.
 * Pins are colour-coded by device status; devices with active alarms pulse.
 * The map centers/zooms to the device set on mount and whenever a
 * `focusedDeviceId` becomes available (e.g. after clicking an alarm).
 */

import { useEffect, useMemo, useRef, useState } from "react";
import L, { LatLngExpression } from "leaflet";
import {
  Marker,
  Popup,
  useMap,
} from "react-leaflet";
import "leaflet/dist/leaflet.css";

import MapView from "../../../components/MapView";

import type { PIDSDevice, PIDSAlarm } from "../api";
import { useZoneConfiguration } from "../hooks/useZoneConfiguration";
import ZoneRenderer from "./layers/ZoneRenderer";
import PointRenderer, { type MergedPointData } from "./layers/PointRenderer";
import ZoneLabelRenderer from "./layers/ZoneLabelRenderer";
import TopologyLegend from "./layers/TopologyLegend";
import TopologyDebugControl, { TopologyDebugOptions } from "./layers/TopologyDebugControl";
import AlarmRenderer from "./layers/AlarmRenderer";
import { matchAlarmToTopology, enrichAlarmWithTopologyCoords } from "../utils/alarmGisMatcher";
import type { AssetRecord } from "../../../api/assets";

import { usePIDSStore } from "../store/pidsStore";

const DEFAULT_CENTER: LatLngExpression = [28.6139, 77.209];
const DEFAULT_ZOOM = 13;

const BASEMAP =
  "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png";



function FitToTopology({ config }: { config: any }) {
  const map = useMap();
  const { mapResetTrigger } = usePIDSStore();

  useEffect(() => {
    if (!config || !config.meta || !config.meta.is_active) {
      map.setView(DEFAULT_CENTER, DEFAULT_ZOOM, { animate: true, duration: 0.35 });
      return;
    }

    const allPts: [number, number][] = [];
    config.zones.forEach((zone: any) => {
      zone.paths.forEach((path: any) => {
        if (path.is_enabled) {
          allPts.push([path.start_point.latitude, path.start_point.longitude]);
          allPts.push([path.end_point.latitude, path.end_point.longitude]);
        }
      });
    });

    if (allPts.length > 0) {
      const bounds = L.latLngBounds(allPts);
      const timer = setTimeout(() => {
        map.invalidateSize();
        map.fitBounds(bounds.pad(0.15), { animate: true, duration: 0.35 });
      }, 50);
      
      return () => clearTimeout(timer);
    } else {
      map.setView(DEFAULT_CENTER, DEFAULT_ZOOM, { animate: true, duration: 0.35 });
    }
  }, [config, map, mapResetTrigger]);
  return null;
}

function FitToDevices({ devices, skip }: { devices: PIDSDevice[], skip?: boolean }) {
  const map = useMap();
  const fitted = useRef(false);
  useEffect(() => {
    if (skip || fitted.current) return;
    const pts = devices
      .filter((d) => d.latitude != null && d.longitude != null)
      .map(
        (d) => [d.latitude as number, d.longitude as number] as [number, number],
      );
    if (pts.length === 0) return;
    fitted.current = true;
    if (pts.length === 1) map.setView(pts[0], 15);
    else map.fitBounds(L.latLngBounds(pts).pad(0.2));
  }, [devices, map]);
  return null;
}

function FocusOn({
  device,
  alarm,
  point,
  config,
}: {
  device: PIDSDevice | null;
  alarm?: PIDSAlarm | null;
  point?: MergedPointData | null;
  config?: any;
}) {
  const map = useMap();
  useEffect(() => {
    let target: L.LatLngExpression | null = null;
    let focusPerimeter = false;
    
    if (alarm) {
      if (alarm.latitude != null && alarm.longitude != null) {
        target = [alarm.latitude, alarm.longitude];
      } else {
        focusPerimeter = true;
      }
    } else if (point) {
      target = [point.latitude, point.longitude];
    } else if (device && device.latitude != null && device.longitude != null) {
      target = [device.latitude, device.longitude];
    } else {
      focusPerimeter = true;
    }

    if (focusPerimeter && config && config.meta && config.meta.is_active) {
      const allPts: [number, number][] = [];
      config.zones.forEach((zone: any) => {
        zone.paths.forEach((path: any) => {
          if (path.is_enabled) {
            allPts.push([path.start_point.latitude, path.start_point.longitude]);
            allPts.push([path.end_point.latitude, path.end_point.longitude]);
          }
        });
      });
      if (allPts.length > 0) {
        const bounds = L.latLngBounds(allPts);
        map.fitBounds(bounds.pad(0.15), { animate: true, duration: 0.35 });
      } else {
        map.setView(DEFAULT_CENTER, DEFAULT_ZOOM, { animate: true, duration: 0.35 });
      }
      return;
    }

    if (!target) return;

    const latLng = L.latLng(target as [number, number]);
    const isVisible = map.getBounds().contains(latLng);

    if (isVisible) {
      map.panTo(target, { animate: true, duration: 0.25 });
    } else {
      const currentZoom = map.getZoom();
      map.flyTo(target, Math.max(currentZoom, 18), { animate: true, duration: 0.25 });
    }
  }, [device, alarm, point, map]);
  return null;
}

interface Props {
  devices: PIDSDevice[];
  alarms?: PIDSAlarm[];
  alarmedDeviceIds: Set<string>;
  focusedDevice: PIDSDevice | null;
  onSelectDevice?: (id: string) => void;
}

export default function PerimeterMap({
  devices,
  alarms = [],
  alarmedDeviceIds,
  focusedDevice,
  onSelectDevice,
}: Props) {
  const { alarmUI, setAlarmUI, mapResetTrigger } = usePIDSStore();
  
  const selectedPidsAssetIds = usePIDSStore((s) => s.selectedPidsAssetIds);
  const { config, isLoading: isConfigLoading } = useZoneConfiguration(selectedPidsAssetIds);

  // Enrich alarms with interpolated GIS coordinates if native GPS is missing (e.g., FlexZone)
  const enrichedAlarms = useMemo(() => {
    return alarms.map(alarm => {
      const device = devices.find(d => d.id === alarm.device_id);
      return enrichAlarmWithTopologyCoords(alarm, config, device?.asset_id);
    });
  }, [alarms, config, devices]);

  // Find focused alarm strictly from active UI state
  const focusedAlarm = useMemo(() => {
    if (!alarmUI.focusedAlarmId) return null;
    return enrichedAlarms.find(a => a.id === alarmUI.focusedAlarmId) || null;
  }, [enrichedAlarms, alarmUI.focusedAlarmId]);
  


  // Topology Debug State
  const [debugOptions, setDebugOptions] = useState<TopologyDebugOptions>({
    showPoints: true,
    showLabels: true,
  });

  // Compute GIS match when an alarm is selected
  const gisMatch = useMemo(() => {
    if (focusedAlarm && config?.meta?.is_active) {
      const device = devices.find(d => d.id === focusedAlarm.device_id);
      const match = matchAlarmToTopology(focusedAlarm, config, device?.asset_id);
      console.log(`[ALARM MATCH] Alarm: ${focusedAlarm.id} | Match: ${match.status} | Reason: ${match.message || "Valid Match"}`);
      return match;
    }
    return null;
  }, [focusedAlarm, config]);

  const highlightedPathId = gisMatch?.path?.id || null;

  const mappedAssets = useMemo(() => {
    return devices
      .filter(d => d.latitude != null && d.longitude != null)
      .map(d => ({
        id: d.id,
        name: d.name,
        type: "PIDS_NODE",
        status: d.status,
        latitude: d.latitude!,
        longitude: d.longitude!
      })) as AssetRecord[];
  }, [devices]);

  return (
    <div style={{ position: "relative", width: "100%", height: "100%" }}>
      <MapView mapHeight="100%" assets={mappedAssets} hideToolbar={true}>
        {/* Fit prioritizing topology if available, else devices */}
        {config && config.meta && config.meta.is_active ? (
          <FitToTopology config={config} />
        ) : (
          <FitToDevices devices={devices} />
        )}
        
        <FocusOn 
          device={focusedDevice} 
          alarm={focusedAlarm} 
          point={alarmUI.focusedPoint} 
          config={config}
        />

        {/* GIS Base Rendering for PIDS Perimeter */}
        {config && config.meta && config.meta.is_active && (
          <>
            <ZoneRenderer 
              config={config} 
              debugOptions={debugOptions} 
              highlightedPathId={highlightedPathId}
            />
            <PointRenderer 
              config={config} 
              debugOptions={debugOptions} 
              onPointSelect={(point) => {
                if (alarmUI.focusedPoint?.id === point.id) {
                  setAlarmUI({ focusedPoint: null });
                } else {
                  const plainPoint = {
                    id: point.id,
                    latitude: point.latitude,
                    longitude: point.longitude,
                    altitude: point.altitude,
                    pointNumbers: Array.from(point.pointNumbers),
                    zones: Array.from(point.zones),
                    pathNames: Array.from(point.pathNames),
                  };
                  setAlarmUI({ focusedPoint: plainPoint, focusedAlarmId: null });
                }
              }} 
            />
            <ZoneLabelRenderer config={config} debugOptions={debugOptions} />
          </>
        )}

        <AlarmRenderer 
          alarms={enrichedAlarms}
          focusedAlarmId={alarmUI.focusedAlarmId}
          showAllAlarms={alarmUI.showAllAlarms}
          onAlarmSelect={(alarm) => {
            // Toggle Logic
            if (alarmUI.focusedAlarmId === alarm.id) {
              setAlarmUI({ focusedAlarmId: null });
            } else {
              setAlarmUI({ focusedAlarmId: alarm.id, focusedPoint: null });
            }
          }}
        />


      </MapView>



      {/* No Config Overlay */}
      {(!config || !config.meta || !config.meta.is_active) && !isConfigLoading && (
        <div
          style={{
            position: "absolute",
            inset: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
            zIndex: 1000,
          }}
        >
          <div
            style={{
              background: "rgba(0,0,0,0.75)",
              padding: "12px 24px",
              borderRadius: 8,
              fontSize: 13,
              color: "#fff",
              letterSpacing: 0.5,
              fontWeight: 500,
              boxShadow: "0 4px 12px rgba(0,0,0,0.3)"
            }}
          >
            No Zone Configuration Uploaded
          </div>
        </div>
      )}

      {/* Validation & Topology Overlays (outside Leaflet map container) */}
      {config && config.meta && config.meta.is_active && (
        <>
          <TopologyDebugControl options={debugOptions} onChange={setDebugOptions} />
          <TopologyLegend config={config} />
        </>
      )}
    </div>
  );
}
